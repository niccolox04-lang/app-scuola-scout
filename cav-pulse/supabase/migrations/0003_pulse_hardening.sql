-- CAV-Pulse · indurimento: Storage privato, creazione con limiti di frequenza e controlli sul testo lato database,
-- conservazione pianificata. NON APPLICATO a nessun database remoto. Verificato in locale (tests/sql.test.ts).

-- ============ Storage privato per le immagini ============
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('pulse-images', 'pulse-images', false, 460800, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false, file_size_limit = 460800, allowed_mime_types = array['image/jpeg','image/png','image/webp'];

-- Il percorso deve iniziare con l'id di chi carica. Nessuna policy di update/delete: i file si eliminano solo con le funzioni di sistema.
create policy pulse_images_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'pulse-images' and (storage.foldername(name))[1] = auth.uid()::text and pulse.my_role() = 'studente');
create policy pulse_images_select on storage.objects for select to authenticated
  using (bucket_id = 'pulse-images' and ((storage.foldername(name))[1] = auth.uid()::text or pulse.is_moderator()));
-- Le immagini pubbliche (approvate) si mostrano solo con URL firmati a scadenza breve generati da una Edge Function.

-- ============ Controlli sul testo lato database (secondo livello, oltre a quelli del client) ============
create function pulse.text_safe(p_text text, p_standard boolean) returns void language plpgsql immutable as $$
begin
  if p_text ~* '[[:alnum:]._%+-]+\s?@\s?[[:alnum:].-]+\.[a-z]{2,}' then raise exception 'il testo contiene un indirizzo email' using errcode = '22023'; end if;
  if p_text ~* '(https?://|www\.)' then raise exception 'il testo contiene un collegamento' using errcode = '22023'; end if;
  if p_text ~ '\y(\+39[ .-]?)?3[0-9]{2}[ .-]?[0-9]{3}[ .-]?[0-9]{3,4}\y' then raise exception 'il testo contiene un numero di telefono' using errcode = '22023'; end if;
  if p_text ~* '\y[a-z]{6}[0-9]{2}[a-z][0-9]{2}[a-z][0-9]{3}[a-z]\y' then raise exception 'il testo contiene un codice fiscale' using errcode = '22023'; end if;
  if p_standard and p_text ~ '\y(prof(\.|essore|essoressa|\.ssa)?|signor[ae]?|compagn[oa]|bidell[oa])\s+[A-ZÀ-Ý][a-zà-ÿ'']{2,}' then
    raise exception 'il testo identifica una persona' using errcode = '22023'; end if;
end $$;

-- ============ Creazione tramite RPC (limiti di frequenza, sospensione, duplicati, ruolo) ============
create function pulse.create_report(p_title text, p_description text, p_category text, p_sede text, p_topic text, p_visibility text) returns uuid
language plpgsql security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles; rid uuid;
begin
  me := pulse.require_role('studente');
  if me.suspended_until is not null and me.suspended_until > now() then raise exception 'account sospeso' using errcode = '42501'; end if;
  if p_visibility not in ('standard','riservata') then raise exception 'visibilità non valida' using errcode = '22023'; end if;
  perform pulse.text_safe(p_title, p_visibility = 'standard'); perform pulse.text_safe(p_description, p_visibility = 'standard');
  if exists (select 1 from pulse.reports where author_id = me.id and status <> 'ritirata' and lower(title) = lower(p_title) and created_at > now() - interval '30 days') then
    raise exception 'segnalazione già inviata' using errcode = '23505'; end if;
  perform pulse.rate_check('report.create', 5, interval '1 day');
  insert into pulse.reports(author_id, title, description, category, sede, topic, visibility) values (me.id, p_title, p_description, p_category, p_sede, p_topic, p_visibility) returning id into rid;
  insert into pulse.status_history(target_type, target_id, from_status, to_status, actor_id, actor_role, reason) values ('report', rid, null, 'in_revisione', me.id, me.role, 'Segnalazione inviata alla moderazione.');
  return rid;
end $$;

create function pulse.attach_report_image(p_report uuid, p_path text, p_mime text, p_bytes int) returns void
language plpgsql security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles;
begin
  me := pulse.require_role('studente');
  if not exists (select 1 from pulse.reports where id = p_report and author_id = me.id and status = 'in_revisione') then raise exception 'segnalazione non idonea' using errcode = '42501'; end if;
  if split_part(p_path, '/', 1) <> me.id::text then raise exception 'percorso non consentito' using errcode = '42501'; end if;
  if not exists (select 1 from storage.objects where bucket_id = 'pulse-images' and name = p_path) then raise exception 'file non caricato' using errcode = '22023'; end if;
  insert into pulse.report_images(report_id, owner_id, storage_path, mime, bytes) values (p_report, me.id, p_path, p_mime, p_bytes);
  update pulse.reports set image_path = p_path where id = p_report;
end $$;

create function pulse.create_proposal_draft(p_title text, p_problem text, p_solution text, p_benefits text, p_resources text, p_difficulties text,
  p_kind text, p_category text, p_sede text, p_topic text, p_group uuid, p_wants boolean, p_skills text[]) returns uuid
language plpgsql security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles; pid uuid; t text;
begin
  me := pulse.require_role('studente');
  if me.suspended_until is not null and me.suspended_until > now() then raise exception 'account sospeso' using errcode = '42501'; end if;
  foreach t in array array[p_title, p_problem, p_solution, p_benefits, p_resources, p_difficulties] loop perform pulse.text_safe(coalesce(t, ''), true); end loop;
  perform pulse.rate_check('proposal.create', 3, interval '1 day');
  insert into pulse.proposals(author_id, title, problem, solution, benefits, resources, difficulties, kind, category, sede, topic, group_id, wants_collaborators, collaborator_skills)
  values (me.id, p_title, p_problem, p_solution, p_benefits, coalesce(p_resources, ''), p_difficulties, p_kind, p_category, p_sede, p_topic, p_group, coalesce(p_wants, false), coalesce(p_skills, '{}')) returning id into pid;
  return pid;
end $$;

create function pulse.flag_content(p_type text, p_target uuid, p_reason text) returns void
language plpgsql security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles; visible boolean;
begin
  me := pulse.active_profile();
  if me.id is null or (me.suspended_until is not null and me.suspended_until > now()) then raise exception 'non consentito' using errcode = '42501'; end if;
  if p_type = 'report' then select exists (select 1 from pulse.reports where id = p_target and visibility = 'standard' and status in ('pubblicata','presa_in_carico','risolta')) into visible;
  else select exists (select 1 from pulse.proposals where id = p_target and moderation = 'approvata' and status <> 'bozza') into visible; end if;
  if not visible then raise exception 'contenuto non disponibile' using errcode = 'P0002'; end if;
  perform pulse.rate_check('flag.create', 10, interval '1 day');
  insert into pulse.abuse_flags(target_type, target_id, reporter_id, reason) values (p_type, p_target, me.id, p_reason);
end $$;

create function pulse.request_collaboration(p_proposal uuid, p_area text, p_availability text) returns void
language plpgsql security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles; prop pulse.proposals;
begin
  me := pulse.require_role('studente');
  if me.suspended_until is not null and me.suspended_until > now() then raise exception 'account sospeso' using errcode = '42501'; end if;
  select * into prop from pulse.proposals where id = p_proposal and moderation = 'approvata' and wants_collaborators
    and status in ('raccolta_sostegno','attesa_valutazione','trasferita_referente','in_valutazione','approvata','in_realizzazione');
  if prop.id is null or prop.author_id = me.id then raise exception 'non disponibile' using errcode = '42501'; end if;
  perform pulse.rate_check('collab.request', 10, interval '1 day');
  insert into pulse.initiative_members(proposal_id, user_id, area, availability) values (p_proposal, me.id, p_area, p_availability);
end $$;

-- Il sostegno: stessa funzione di 0001, più il limite di frequenza.
create or replace function pulse.toggle_support(p_proposal uuid) returns boolean language plpgsql security definer set search_path = pulse, pg_temp as $$
declare prop pulse.proposals; me pulse.profiles; removed int;
begin
  me := pulse.active_profile();
  if me.id is null or me.role <> 'studente' or (me.suspended_until is not null and me.suspended_until > now()) then raise exception 'non consentito' using errcode = '42501'; end if;
  select * into prop from pulse.proposals where id = p_proposal;
  if prop.id is null or prop.moderation <> 'approvata' or prop.status not in ('raccolta_sostegno','attesa_valutazione','trasferita_referente','in_valutazione') then raise exception 'non disponibile' using errcode = '42501'; end if;
  if prop.author_id = me.id then raise exception 'non puoi sostenere una tua proposta' using errcode = '42501'; end if;
  perform pulse.rate_check('support.toggle', 30, interval '10 minutes');
  delete from pulse.proposal_support where proposal_id = p_proposal and user_id = me.id;
  get diagnostics removed = row_count;
  if removed = 0 then insert into pulse.proposal_support(proposal_id, user_id) values (p_proposal, me.id); end if;
  return removed = 0;
end $$;

-- Da ora si scrive solo tramite le funzioni: niente più INSERT diretti dai client.
drop policy reports_insert on pulse.reports;
drop policy proposals_insert on pulse.proposals;
drop policy members_insert on pulse.initiative_members;
drop policy flags_insert on pulse.abuse_flags;
revoke insert on pulse.reports, pulse.proposals, pulse.initiative_members, pulse.abuse_flags from authenticated;
-- La modifica delle bozze resta diretta ma validata dai CHECK; per un secondo livello vedi la nota in docs/ARCHITETTURA.md.
grant execute on function pulse.create_report, pulse.attach_report_image, pulse.create_proposal_draft, pulse.flag_content, pulse.request_collaboration, pulse.toggle_support to authenticated;

-- ============ Conservazione: tempi PROVVISORI (da confermare con titolare e DPO) ============
-- Il registro è append-only; solo questa funzione può eliminare righe scadute (variabile locale alla transazione).
create or replace function pulse.audit_immutable() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' and current_setting('pulse.purging', true) = 'on' then return old; end if;
  raise exception 'registro in sola aggiunta';
end $$;

create or replace function pulse.purge_retention() returns void language plpgsql security definer set search_path = pulse, pg_temp as $$
begin
  perform set_config('pulse.purging', 'on', true);
  delete from storage.objects where bucket_id = 'pulse-images' and name in (
    select i.storage_path from pulse.report_images i join pulse.reports r on r.id = i.report_id where r.status in ('ritirata','respinta') and r.updated_at < now() - interval '90 days');
  delete from pulse.reports where status in ('ritirata','respinta') and updated_at < now() - interval '90 days';
  delete from pulse.rate_events where at < now() - interval '2 days';
  delete from pulse.audit_logs where created_at < now() - interval '365 days';
  perform set_config('pulse.purging', 'off', true);
end $$;
revoke all on function pulse.purge_retention() from public, authenticated, anon;

-- Pianificazione giornaliera alle 03:00 solo se l'estensione pg_cron è abilitata (Supabase: Database → Extensions).
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('pulse-retention', '0 3 * * *', 'select pulse.purge_retention()');
  else
    raise notice 'pg_cron non abilitato: pianificare pulse.purge_retention() manualmente.';
  end if;
end $$;
