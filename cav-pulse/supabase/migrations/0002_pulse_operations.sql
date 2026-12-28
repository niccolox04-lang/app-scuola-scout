-- CAV-Pulse · completamento dello schema: attività, aggiornamenti, immagini, limiti e RPC delle operazioni.
-- NON APPLICATO a nessun database remoto. Verificato in locale (tests/sql.test.ts).

create table pulse.tasks (
  id uuid primary key default gen_random_uuid(),
  initiative_id uuid not null references pulse.initiatives(id) on delete cascade,
  title text not null check (char_length(title) between 5 and 90),
  status text not null default 'da_fare' check (status in ('da_fare','assegnata','completata')),
  assignee_id uuid references pulse.profiles(id) on delete set null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table pulse.updates (
  id uuid primary key default gen_random_uuid(),
  proposal_id uuid not null references pulse.proposals(id) on delete cascade,
  author_id uuid references pulse.profiles(id) on delete set null,
  author_role pulse.ruolo not null,
  kind text not null check (kind in ('aggiornamento','risultato')),
  title text not null check (char_length(title) between 5 and 90),
  body text not null check (char_length(body) between 20 and 800),
  created_at timestamptz not null default now()
);
-- Metadati delle immagini: il file vive in un bucket Storage PRIVATO ("pulse-images"), accessibile solo con URL firmati.
create table pulse.report_images (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references pulse.reports(id) on delete cascade,
  owner_id uuid references pulse.profiles(id) on delete cascade,
  storage_path text not null check (storage_path !~ '\.\.' and storage_path ~ '^[a-z0-9/_-]+\.(jpg|png|webp)$'),
  mime text not null check (mime in ('image/jpeg','image/png','image/webp')),
  bytes integer not null check (bytes between 1 and 460800),
  created_at timestamptz not null default now()
);
create table pulse.rate_events (
  id bigint generated always as identity primary key,
  user_id uuid not null, action text not null, at timestamptz not null default now()
);
create index rate_events_idx on pulse.rate_events(user_id, action, at desc);

alter table pulse.tasks enable row level security;
alter table pulse.updates enable row level security;
alter table pulse.report_images enable row level security;
alter table pulse.rate_events enable row level security; -- nessuna policy: solo le funzioni definer la usano

create policy updates_select on pulse.updates for select to authenticated using (
  pulse.is_moderator() or exists (select 1 from pulse.proposals p where p.id = proposal_id and (p.moderation = 'approvata' or p.author_id = auth.uid() or p.referent_id = auth.uid())));
create policy tasks_select on pulse.tasks for select to authenticated using (
  exists (select 1 from pulse.initiatives i join pulse.proposals p on p.id = i.proposal_id where i.id = initiative_id and (p.moderation = 'approvata' or i.referent_id = auth.uid())) or pulse.is_moderator());
create policy images_select on pulse.report_images for select to authenticated using (
  owner_id = auth.uid() or pulse.is_moderator());

-- ============ Limiti di frequenza (tabella allineata a src/config.ts) ============
create function pulse.rate_check(p_action text, p_max int, p_window interval) returns void
language plpgsql security definer set search_path = pulse, pg_temp as $$
declare used int;
begin
  delete from pulse.rate_events where at < now() - interval '2 days';
  select count(*) into used from pulse.rate_events where user_id = auth.uid() and action = p_action and at > now() - p_window;
  if used >= p_max then raise exception 'limite raggiunto' using errcode = '54000'; end if;
  insert into pulse.rate_events(user_id, action) values (auth.uid(), p_action);
end $$;

-- ============ Operazioni ============
create function pulse.require_role(variadic p_roles pulse.ruolo[]) returns pulse.profiles
language plpgsql stable security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles;
begin
  me := pulse.active_profile();
  if me.id is null or not (me.role = any(p_roles)) then raise exception 'non consentito' using errcode = '42501'; end if;
  return me;
end $$;

create function pulse.check_reason(p text) returns void language plpgsql immutable as $$
begin if char_length(trim(coalesce(p, ''))) < 10 then raise exception 'motivazione obbligatoria' using errcode = '22023'; end if; end $$;

create function pulse.moderate_proposal(p_proposal uuid, p_decision text, p_reason text) returns void
language plpgsql security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles; prop pulse.proposals;
begin
  me := pulse.require_role('moderatore','admin'); perform pulse.check_reason(p_reason);
  select * into prop from pulse.proposals where id = p_proposal for update;
  if prop.id is null or prop.moderation = 'non_inviata' then raise exception 'non trovata' using errcode = 'P0002'; end if;
  if p_decision = 'approva' then
    if prop.moderation <> 'in_revisione' then raise exception 'non in revisione' using errcode = '22023'; end if;
    update pulse.proposals set moderation = 'approvata', updated_at = now() where id = p_proposal;
  elsif p_decision = 'respingi' then
    update pulse.proposals set moderation = 'respinta', moderation_note = p_reason, status = 'bozza', updated_at = now() where id = p_proposal;
    insert into pulse.status_history(target_type, target_id, from_status, to_status, actor_id, actor_role, reason) values ('proposal', p_proposal, prop.status::text, 'bozza', me.id, me.role, p_reason);
  elsif p_decision = 'nascondi' then
    update pulse.proposals set moderation = 'nascosta', updated_at = now() where id = p_proposal;
  else raise exception 'decisione non valida' using errcode = '22023'; end if;
  insert into pulse.moderation_actions(actor_id, target_type, target_id, action, reason) values (me.id, 'proposal', p_proposal, p_decision, p_reason);
  perform pulse.audit('moderazione.' || p_decision, 'proposal', p_proposal::text, p_reason);
end $$;

create function pulse.create_group(p_title text, p_summary text, p_category text, p_sede text, p_topic text, p_reports uuid[]) returns uuid
language plpgsql security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles; gid uuid; n int;
begin
  me := pulse.require_role('moderatore','admin');
  select count(distinct id) into n from pulse.reports where id = any(p_reports) and group_id is null and status in ('pubblicata','presa_in_carico','risolta','in_revisione');
  if n < 2 or n <> cardinality(p_reports) then raise exception 'servono almeno due segnalazioni disponibili' using errcode = '22023'; end if;
  insert into pulse.report_groups(title, summary, category, sede, topic, created_by) values (p_title, p_summary, p_category, p_sede, p_topic, me.id) returning id into gid;
  update pulse.reports set group_id = gid where id = any(p_reports);
  insert into pulse.moderation_actions(actor_id, target_type, target_id, action, reason) values (me.id, 'group', gid, 'gruppo_creato', n || ' segnalazioni');
  perform pulse.audit('gruppo.creato', 'group', gid::text);
  return gid;
end $$;

-- Si toglie solo il collegamento: la segnalazione originale non viene mai cancellata.
create function pulse.unlink_report(p_report uuid, p_reason text) returns void
language plpgsql security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles;
begin
  me := pulse.require_role('moderatore','admin'); perform pulse.check_reason(p_reason);
  update pulse.reports set group_id = null, updated_at = now() where id = p_report and group_id is not null;
  if not found then raise exception 'non collegata' using errcode = '22023'; end if;
  insert into pulse.moderation_actions(actor_id, target_type, target_id, action, reason) values (me.id, 'group', p_report, 'segnalazione_rimossa', p_reason);
end $$;

create function pulse.assign_referent(p_proposal uuid, p_referent uuid) returns void
language plpgsql security definer set search_path = pulse, pg_temp as $$
begin
  perform pulse.require_role('moderatore','admin');
  if not exists (select 1 from pulse.profiles where id = p_referent and role = 'referente' and active) then raise exception 'referente non valido' using errcode = '22023'; end if;
  update pulse.proposals set referent_id = p_referent, updated_at = now() where id = p_proposal and moderation = 'approvata';
  if not found then raise exception 'proposta non disponibile' using errcode = '22023'; end if;
  update pulse.initiatives set referent_id = p_referent where proposal_id = p_proposal;
  perform pulse.audit('proposta.referente', 'proposal', p_proposal::text);
end $$;

create function pulse.create_initiative(p_proposal uuid, p_title text, p_description text) returns uuid
language plpgsql security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles; prop pulse.proposals; iid uuid;
begin
  me := pulse.require_role('referente','admin');
  select * into prop from pulse.proposals where id = p_proposal;
  if prop.id is null or prop.moderation <> 'approvata' or prop.status not in ('approvata','in_realizzazione') or prop.referent_id is null then raise exception 'proposta non idonea' using errcode = '22023'; end if;
  if me.role = 'referente' and prop.referent_id <> me.id then raise exception 'non assegnata a te' using errcode = '42501'; end if;
  insert into pulse.initiatives(proposal_id, title, description, referent_id) values (p_proposal, p_title, p_description, prop.referent_id) returning id into iid;
  insert into pulse.status_history(target_type, target_id, from_status, to_status, actor_id, actor_role, reason) values ('initiative', iid, null, 'in_preparazione', me.id, me.role, 'Iniziativa avviata.');
  perform pulse.audit('iniziativa.creata', 'initiative', iid::text);
  return iid;
end $$;

create function pulse.post_update(p_proposal uuid, p_kind text, p_title text, p_body text) returns uuid
language plpgsql security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles; prop pulse.proposals; uid uuid;
begin
  me := pulse.require_role('referente','admin');
  select * into prop from pulse.proposals where id = p_proposal;
  if prop.id is null or prop.moderation <> 'approvata' then raise exception 'proposta non pubblica' using errcode = '22023'; end if;
  if me.role = 'referente' and prop.referent_id <> me.id then raise exception 'non assegnata a te' using errcode = '42501'; end if;
  if p_kind = 'risultato' and prop.status <> 'realizzata' then raise exception 'risultato solo per proposte realizzate' using errcode = '22023'; end if;
  insert into pulse.updates(proposal_id, author_id, author_role, kind, title, body) values (p_proposal, me.id, me.role, p_kind, p_title, p_body) returning id into uid;
  perform pulse.audit('aggiornamento.pubblicato', 'proposal', p_proposal::text, p_kind);
  return uid;
end $$;

create function pulse.review_collaboration(p_member uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles; prop pulse.proposals; m pulse.initiative_members;
begin
  me := pulse.require_role('moderatore','referente','admin');
  select * into m from pulse.initiative_members where id = p_member and status in ('in_attesa','accettata','rifiutata');
  if m.id is null then raise exception 'non trovata' using errcode = 'P0002'; end if;
  select * into prop from pulse.proposals where id = m.proposal_id;
  if not (me.role = 'admin' or (me.role = 'referente' and prop.referent_id = me.id) or (me.role = 'moderatore' and prop.referent_id is null)) then raise exception 'non consentito' using errcode = '42501'; end if;
  update pulse.initiative_members set status = case when p_accept then 'accettata' else 'rifiutata' end where id = p_member;
  perform pulse.audit('collaborazione.' || case when p_accept then 'accettata' else 'rifiutata' end, 'membership', p_member::text);
end $$;

create function pulse.resolve_flag(p_flag uuid, p_accept boolean, p_reason text, p_hide boolean default false) returns void
language plpgsql security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles; f pulse.abuse_flags;
begin
  me := pulse.require_role('moderatore','admin'); perform pulse.check_reason(p_reason);
  select * into f from pulse.abuse_flags where id = p_flag and status = 'aperta' for update;
  if f.id is null then raise exception 'già gestita' using errcode = '22023'; end if;
  update pulse.abuse_flags set status = case when p_accept then 'accolta' else 'respinta' end, resolved_by = me.id, resolution_note = p_reason where id = p_flag;
  insert into pulse.moderation_actions(actor_id, target_type, target_id, action, reason) values (me.id, 'flag', p_flag, case when p_accept then 'accolta' else 'respinta' end, p_reason);
  if p_accept and p_hide then
    if f.target_type = 'report' then perform pulse.moderate_report(f.target_id, 'nascondi', p_reason); else perform pulse.moderate_proposal(f.target_id, 'nascondi', p_reason); end if;
  end if;
end $$;

-- Sospende l'autore di un contenuto senza restituire mai la sua identità.
create function pulse.suspend_author_of(p_type text, p_target uuid, p_days int, p_reason text) returns void
language plpgsql security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles; author uuid;
begin
  me := pulse.require_role('moderatore','admin'); perform pulse.check_reason(p_reason);
  if p_days not between 1 and 90 then raise exception 'durata non valida' using errcode = '22023'; end if;
  if p_type = 'report' then select author_id into author from pulse.reports where id = p_target; else select author_id into author from pulse.proposals where id = p_target; end if;
  update pulse.profiles set suspended_until = now() + make_interval(days => p_days) where id = author and role = 'studente';
  if not found then raise exception 'operazione non disponibile' using errcode = '22023'; end if;
  insert into pulse.moderation_actions(actor_id, target_type, target_id, action, reason) values (me.id, p_type, p_target, 'sospensione_autore', p_days || ' giorni. ' || p_reason);
end $$;

create function pulse.set_role(p_user uuid, p_role pulse.ruolo, p_reason text) returns void
language plpgsql security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles; target pulse.profiles;
begin
  me := pulse.require_role('admin'); perform pulse.check_reason(p_reason);
  select * into target from pulse.profiles where id = p_user;
  if target.id is null then raise exception 'non trovato' using errcode = 'P0002'; end if;
  if target.id = me.id then raise exception 'non puoi cambiare il tuo ruolo' using errcode = '42501'; end if;
  if target.role = 'admin' and (select count(*) from pulse.profiles where role = 'admin' and active) <= 1 then raise exception 'deve restare un amministratore' using errcode = '22023'; end if;
  update pulse.profiles set role = p_role where id = p_user;
  insert into pulse.moderation_actions(actor_id, target_type, target_id, action, reason) values (me.id, 'profile', p_user, 'ruolo_' || target.role || '_a_' || p_role, p_reason);
  perform pulse.audit('utente.ruolo', 'profile', p_user::text, target.role || ' -> ' || p_role);
end $$;

-- Cancellazione del proprio account: riservate e bozze eliminate, contenuti pubblici anonimizzati.
create function pulse.delete_my_account() returns void
language plpgsql security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles;
begin
  me := pulse.require_role('studente');
  delete from pulse.proposal_support where user_id = me.id;
  delete from pulse.initiative_members where user_id = me.id;
  update pulse.tasks set assignee_id = null, status = case when status = 'assegnata' then 'da_fare' else status end where assignee_id = me.id;
  update pulse.abuse_flags set reporter_id = null where reporter_id = me.id;
  delete from storage.objects where bucket_id = 'pulse-images' and (storage.foldername(name))[1] = me.id::text;
  delete from pulse.report_images where owner_id = me.id;
  delete from pulse.reports where author_id = me.id and (visibility = 'riservata' or status = 'in_revisione');
  delete from pulse.proposals where author_id = me.id and (status = 'bozza' or moderation <> 'approvata');
  update pulse.reports set author_id = null where author_id = me.id;
  update pulse.proposals set author_id = null where author_id = me.id;
  update pulse.profiles set alias = 'Account rimosso', active = false where id = me.id;
  perform pulse.audit('account.cancellazione', 'profile', me.id::text);
end $$;

revoke all on all functions in schema pulse from public;
grant execute on function pulse.moderate_proposal, pulse.create_group, pulse.unlink_report, pulse.assign_referent, pulse.create_initiative,
  pulse.post_update, pulse.review_collaboration, pulse.resolve_flag, pulse.suspend_author_of, pulse.set_role, pulse.delete_my_account to authenticated;
grant select on pulse.tasks, pulse.updates, pulse.report_images to authenticated;
-- rate_check, require_role, check_reason restano interne: eseguibili solo dal proprietario (funzioni definer).
