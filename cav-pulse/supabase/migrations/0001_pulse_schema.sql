-- CAV-Pulse · schema PostgreSQL pronto per Supabase.
-- NON APPLICATO a nessun database remoto. Verificato solo in locale (tests/sql.test.ts con PGlite).
-- Schema dedicato "pulse": non tocca core.* né le tabelle delle altre app CAV Suite.
-- Scelte di sicurezza: RLS su tutte le tabelle; scritture sensibili solo tramite funzioni SECURITY DEFINER
-- con search_path fisso; nessun accesso diretto degli studenti ai dati altrui; nessuna service role nel frontend.

create schema if not exists pulse;

create type pulse.ruolo as enum ('studente','moderatore','referente','admin');
create type pulse.stato_proposta as enum ('bozza','raccolta_sostegno','attesa_valutazione','trasferita_referente','in_valutazione','approvata','in_realizzazione','realizzata','non_realizzabile','archiviata');

-- profiles: uno pseudonimo per account. Nessun nome, email o classe qui.
create table pulse.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  alias text not null check (char_length(alias) between 3 and 40),
  role pulse.ruolo not null default 'studente',
  sede text not null default 'non_pertinente' check (sede in ('centrale','succursale','non_pertinente')),
  active boolean not null default true,
  suspended_until timestamptz,
  created_at timestamptz not null default now()
);

create table pulse.report_groups (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 8 and 90),
  summary text not null check (char_length(summary) between 30 and 600),
  category text not null, sede text not null, topic text not null,
  status text not null default 'aperto' check (status in ('aperto','in_proposta','risolto','archiviato')),
  created_by uuid not null references pulse.profiles(id),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table pulse.reports (
  id uuid primary key default gen_random_uuid(),
  author_id uuid references pulse.profiles(id) on delete set null,
  title text not null check (char_length(title) between 8 and 90),
  description text not null check (char_length(description) between 30 and 1500),
  category text not null check (category in ('ambienti','attrezzature','organizzazione','attivita','inclusione','servizi','altro')),
  sede text not null check (sede in ('centrale','succursale','non_pertinente')),
  topic text not null,
  visibility text not null default 'standard' check (visibility in ('standard','riservata')),
  status text not null default 'in_revisione' check (status in ('in_revisione','pubblicata','presa_in_carico','risolta','respinta','nascosta','ritirata')),
  group_id uuid references pulse.report_groups(id) on delete set null,
  image_path text,            -- percorso in un bucket Storage PRIVATO; mai un URL pubblico
  image_approved boolean not null default false,
  moderation_note text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  -- una riservata non può mai essere "pubblicata"
  constraint riservata_mai_pubblica check (visibility = 'standard' or status <> 'pubblicata')
);
create index reports_status_idx on pulse.reports(status, created_at desc);
create index reports_author_idx on pulse.reports(author_id);
create index reports_group_idx on pulse.reports(group_id);

create table pulse.proposals (
  id uuid primary key default gen_random_uuid(),
  author_id uuid references pulse.profiles(id) on delete set null,
  group_id uuid references pulse.report_groups(id) on delete set null,
  title text not null check (char_length(title) between 8 and 90),
  problem text not null check (char_length(problem) between 30 and 1000),
  solution text not null check (char_length(solution) between 30 and 1500),
  benefits text not null check (char_length(benefits) between 15 and 800),
  resources text not null default '',
  difficulties text not null check (char_length(difficulties) between 10 and 600),
  kind text not null check (kind in ('individuale','collettiva','autorizzazione')),
  category text not null, sede text not null, topic text not null,
  status pulse.stato_proposta not null default 'bozza',
  moderation text not null default 'non_inviata' check (moderation in ('non_inviata','in_revisione','approvata','respinta','nascosta')),
  moderation_note text,
  wants_collaborators boolean not null default false,
  collaborator_skills text[] not null default '{}',
  referent_id uuid references pulse.profiles(id),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index proposals_status_idx on pulse.proposals(status, moderation);

-- Un sostegno per account e proposta: vincolo a livello di database, non solo nell'app.
create table pulse.proposal_support (
  proposal_id uuid not null references pulse.proposals(id) on delete cascade,
  user_id uuid not null references pulse.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (proposal_id, user_id)
);

create table pulse.initiatives (
  id uuid primary key default gen_random_uuid(),
  proposal_id uuid not null unique references pulse.proposals(id) on delete cascade,
  title text not null, description text not null,
  referent_id uuid not null references pulse.profiles(id),
  stage text not null default 'in_preparazione' check (stage in ('in_preparazione','in_corso','conclusa','sospesa')),
  outcome text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

-- Collaborazione a scelte chiuse: nessun testo libero tra utenti.
create table pulse.initiative_members (
  id uuid primary key default gen_random_uuid(),
  proposal_id uuid not null references pulse.proposals(id) on delete cascade,
  user_id uuid not null references pulse.profiles(id) on delete cascade,
  area text not null, availability text not null,
  status text not null default 'in_attesa' check (status in ('in_attesa','accettata','rifiutata','ritirata')),
  created_at timestamptz not null default now(),
  unique (proposal_id, user_id)
);

create table pulse.status_history (
  id uuid primary key default gen_random_uuid(),
  target_type text not null check (target_type in ('report','proposal','initiative')),
  target_id uuid not null,
  from_status text, to_status text not null,
  actor_id uuid references pulse.profiles(id) on delete set null,
  actor_role pulse.ruolo not null,
  reason text not null check (char_length(reason) >= 10),
  created_at timestamptz not null default now()
);
create index status_history_target_idx on pulse.status_history(target_type, target_id, created_at);

create table pulse.abuse_flags (
  id uuid primary key default gen_random_uuid(),
  target_type text not null check (target_type in ('report','proposal')),
  target_id uuid not null,
  reporter_id uuid references pulse.profiles(id) on delete set null,
  reason text not null check (reason in ('dati_personali','attacco_a_persona','falso_o_ingannevole','spam','contenuto_inappropriato')),
  status text not null default 'aperta' check (status in ('aperta','accolta','respinta')),
  resolved_by uuid references pulse.profiles(id), resolution_note text,
  created_at timestamptz not null default now()
);
create unique index one_open_flag on pulse.abuse_flags(target_id, reporter_id) where status = 'aperta';

create table pulse.moderation_actions (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references pulse.profiles(id) on delete set null,
  target_type text not null, target_id uuid not null, action text not null,
  reason text not null check (char_length(reason) >= 10),
  created_at timestamptz not null default now()
);

create table pulse.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid, actor_role pulse.ruolo,
  action text not null, target_type text, target_id text, detail text,
  created_at timestamptz not null default now()
);

-- ============ Funzioni di supporto ============
-- Impostazioni: la verifica in due passaggi (aal2) per i ruoli di gestione è OBBLIGATORIA di default.
create table pulse.settings (key text primary key, value text not null);
insert into pulse.settings values ('require_mfa_staff', 'true');
alter table pulse.settings enable row level security;

create function pulse.mfa_ok() returns boolean language sql stable security definer set search_path = pulse, pg_temp as
$$ select (select value from pulse.settings where key = 'require_mfa_staff') = 'false' or coalesce(auth.jwt() ->> 'aal', '') = 'aal2' $$;

-- Profilo attivo dell'utente. Per moderatori, referenti e admin senza aal2 NON restituisce nulla: nessun privilegio.
create function pulse.active_profile() returns pulse.profiles language sql stable security definer set search_path = pulse, pg_temp as
$$ select * from pulse.profiles where id = auth.uid() and active and (role = 'studente' or pulse.mfa_ok()) $$;

create function pulse.my_role() returns pulse.ruolo language sql stable security definer set search_path = pulse, pg_temp as
$$ select role from pulse.active_profile() $$;

create function pulse.is_moderator() returns boolean language sql stable security definer set search_path = pulse, pg_temp as
$$ select coalesce(pulse.my_role() in ('moderatore','admin'), false) $$;

create function pulse.audit(p_action text, p_type text, p_id text, p_detail text default '') returns void
language sql security definer set search_path = pulse, pg_temp as
$$ insert into pulse.audit_logs(actor_id, actor_role, action, target_type, target_id, detail) values (auth.uid(), pulse.my_role(), p_action, p_type, p_id, p_detail) $$;

-- ============ RLS ============
alter table pulse.profiles enable row level security;
alter table pulse.report_groups enable row level security;
alter table pulse.reports enable row level security;
alter table pulse.proposals enable row level security;
alter table pulse.proposal_support enable row level security;
alter table pulse.initiatives enable row level security;
alter table pulse.initiative_members enable row level security;
alter table pulse.status_history enable row level security;
alter table pulse.abuse_flags enable row level security;
alter table pulse.moderation_actions enable row level security;
alter table pulse.audit_logs enable row level security;

-- profiles: ciascuno vede il proprio; l'admin vede tutti. Il ruolo non è modificabile dal client.
create policy profiles_select on pulse.profiles for select to authenticated using (id = auth.uid() or pulse.my_role() = 'admin');

-- reports: l'autore vede le proprie, chi modera vede tutto. Il pubblico passa dalla vista reports_public (senza author_id).
create policy reports_select on pulse.reports for select to authenticated using (author_id = auth.uid() or pulse.is_moderator());
create policy reports_insert on pulse.reports for insert to authenticated
  with check (author_id = auth.uid() and status = 'in_revisione' and group_id is null and not image_approved and moderation_note is null and pulse.my_role() = 'studente');
-- nessuna policy di update/delete per i client: si passa dalle funzioni sotto.

create view pulse.reports_public with (security_invoker = false) as
  select id, title, description, category, sede, topic, status, group_id, date_trunc('day', created_at) as day
  from pulse.reports where visibility = 'standard' and status in ('pubblicata','presa_in_carico','risolta');

create view pulse.groups_public with (security_invoker = false) as
  select g.id, g.title, g.summary, g.category, g.sede, g.topic, g.status,
         (select count(distinct r.author_id) >= 5 from pulse.reports r where r.group_id = g.id and r.visibility = 'standard' and r.status in ('pubblicata','presa_in_carico','risolta')) as widely_reported
  from pulse.report_groups g;

create policy groups_staff on pulse.report_groups for select to authenticated using (pulse.is_moderator());

-- proposals: pubbliche solo se approvate dalla moderazione e non bozza; l'autore vede le sue.
create policy proposals_select on pulse.proposals for select to authenticated
  using ((moderation = 'approvata' and status <> 'bozza') or author_id = auth.uid() or referent_id = auth.uid() or pulse.is_moderator());
create policy proposals_insert on pulse.proposals for insert to authenticated
  with check (author_id = auth.uid() and status = 'bozza' and moderation = 'non_inviata' and referent_id is null and pulse.my_role() = 'studente');
create policy proposals_update_draft on pulse.proposals for update to authenticated
  using (author_id = auth.uid() and status = 'bozza') with check (author_id = auth.uid() and status = 'bozza' and moderation in ('non_inviata','respinta') and referent_id is null);

-- support: ognuno vede solo il proprio sostegno; i conteggi si leggono dalla funzione support_count.
create policy support_select on pulse.proposal_support for select to authenticated using (user_id = auth.uid());

create policy initiatives_select on pulse.initiatives for select to authenticated using (
  exists (select 1 from pulse.proposals p where p.id = proposal_id and (p.moderation = 'approvata' or p.author_id = auth.uid())) or referent_id = auth.uid() or pulse.is_moderator());
create policy members_select on pulse.initiative_members for select to authenticated using (
  user_id = auth.uid() or pulse.my_role() = 'admin' or exists (select 1 from pulse.proposals p where p.id = proposal_id and p.referent_id = auth.uid()));
create policy members_insert on pulse.initiative_members for insert to authenticated
  with check (user_id = auth.uid() and status = 'in_attesa' and pulse.my_role() = 'studente');

create policy history_select on pulse.status_history for select to authenticated using (
  pulse.is_moderator() or (target_type = 'report' and exists (select 1 from pulse.reports r where r.id = target_id and r.author_id = auth.uid()))
  or (target_type = 'proposal' and exists (select 1 from pulse.proposals p where p.id = target_id and (p.moderation = 'approvata' or p.author_id = auth.uid()))));
create policy flags_insert on pulse.abuse_flags for insert to authenticated with check (reporter_id = auth.uid() and status = 'aperta');
create policy flags_select on pulse.abuse_flags for select to authenticated using (pulse.is_moderator());
create policy modactions_select on pulse.moderation_actions for select to authenticated using (pulse.my_role() = 'admin');
create policy audit_select on pulse.audit_logs for select to authenticated using (pulse.my_role() = 'admin');

-- ============ Operazioni sensibili ============
create function pulse.support_count(p_proposal uuid) returns integer language sql stable security definer set search_path = pulse, pg_temp as
$$ select count(*)::int from pulse.proposal_support s join pulse.proposals p on p.id = s.proposal_id
   where s.proposal_id = p_proposal and p.moderation = 'approvata' and p.status <> 'bozza' $$;

create function pulse.toggle_support(p_proposal uuid) returns boolean language plpgsql security definer set search_path = pulse, pg_temp as $$
declare prop pulse.proposals; me pulse.profiles; removed int;
begin
  me := pulse.active_profile();
  if me.id is null or me.role <> 'studente' or (me.suspended_until is not null and me.suspended_until > now()) then raise exception 'non consentito' using errcode = '42501'; end if;
  select * into prop from pulse.proposals where id = p_proposal;
  if prop.id is null or prop.moderation <> 'approvata' or prop.status not in ('raccolta_sostegno','attesa_valutazione','trasferita_referente','in_valutazione') then raise exception 'non disponibile' using errcode = '42501'; end if;
  if prop.author_id = me.id then raise exception 'non puoi sostenere una tua proposta' using errcode = '42501'; end if;
  delete from pulse.proposal_support where proposal_id = p_proposal and user_id = me.id;
  get diagnostics removed = row_count;
  if removed = 0 then insert into pulse.proposal_support(proposal_id, user_id) values (p_proposal, me.id); end if;
  return removed = 0;
end $$;

-- Transizioni consentite (stessa tabella di src/domain/workflow.ts)
create table pulse.transizioni (da pulse.stato_proposta, a pulse.stato_proposta, chi text[], primary key (da, a));
insert into pulse.transizioni values
  ('bozza','raccolta_sostegno','{autore}'),('bozza','archiviata','{autore}'),
  ('raccolta_sostegno','attesa_valutazione','{moderatore,admin}'),('raccolta_sostegno','archiviata','{autore,moderatore,admin}'),
  ('attesa_valutazione','trasferita_referente','{moderatore,admin}'),('attesa_valutazione','raccolta_sostegno','{moderatore,admin}'),('attesa_valutazione','archiviata','{moderatore,admin}'),
  ('trasferita_referente','in_valutazione','{referente,admin}'),('trasferita_referente','attesa_valutazione','{referente,admin}'),
  ('in_valutazione','approvata','{referente,admin}'),('in_valutazione','non_realizzabile','{referente,admin}'),
  ('approvata','in_realizzazione','{referente,admin}'),('approvata','non_realizzabile','{referente,admin}'),
  ('in_realizzazione','realizzata','{referente,admin}'),('in_realizzazione','non_realizzabile','{referente,admin}'),
  ('realizzata','archiviata','{moderatore,admin}'),('non_realizzabile','archiviata','{moderatore,admin}');
alter table pulse.transizioni enable row level security;
create policy transizioni_read on pulse.transizioni for select to authenticated using (true);

create function pulse.change_proposal_status(p_proposal uuid, p_to pulse.stato_proposta, p_reason text) returns void
language plpgsql security definer set search_path = pulse, pg_temp as $$
declare prop pulse.proposals; me pulse.profiles; t pulse.transizioni; ruoli text[] := '{}';
begin
  me := pulse.active_profile();
  if me.id is null then raise exception 'non autenticato' using errcode = '42501'; end if;
  select * into prop from pulse.proposals where id = p_proposal for update;
  if prop.id is null then raise exception 'non trovata' using errcode = 'P0002'; end if;
  if char_length(trim(coalesce(p_reason, ''))) < 10 then raise exception 'motivazione obbligatoria' using errcode = '22023'; end if;
  if prop.author_id = me.id and me.role = 'studente' then ruoli := array_append(ruoli, 'autore'); end if;
  if me.role in ('moderatore','admin') then ruoli := array_append(ruoli, me.role::text); end if;
  if me.role = 'referente' and prop.referent_id = me.id then ruoli := array_append(ruoli, 'referente'); end if;
  select * into t from pulse.transizioni where da = prop.status and a = p_to and chi && ruoli;
  if t.da is null then raise exception 'transizione non consentita' using errcode = '42501'; end if;
  if prop.status <> 'bozza' and prop.moderation <> 'approvata' then raise exception 'moderazione mancante' using errcode = '42501'; end if;
  if p_to = 'trasferita_referente' and prop.referent_id is null then raise exception 'referente mancante' using errcode = '22023'; end if;
  update pulse.proposals set status = p_to, updated_at = now(),
    moderation = case when prop.status = 'bozza' and p_to = 'raccolta_sostegno' then 'in_revisione' else moderation end where id = p_proposal;
  insert into pulse.status_history(target_type, target_id, from_status, to_status, actor_id, actor_role, reason)
    values ('proposal', p_proposal, prop.status::text, p_to::text, me.id, me.role, p_reason);
  perform pulse.audit('proposta.stato', 'proposal', p_proposal::text, prop.status || ' -> ' || p_to);
end $$;

create function pulse.moderate_report(p_report uuid, p_decision text, p_reason text) returns void
language plpgsql security definer set search_path = pulse, pg_temp as $$
declare r pulse.reports; me pulse.profiles; nuovo text;
begin
  me := pulse.active_profile();
  if me.id is null or me.role not in ('moderatore','admin') then raise exception 'non consentito' using errcode = '42501'; end if;
  if char_length(trim(coalesce(p_reason, ''))) < 10 then raise exception 'motivazione obbligatoria' using errcode = '22023'; end if;
  select * into r from pulse.reports where id = p_report for update;
  if r.id is null or r.status = 'ritirata' then raise exception 'non trovata' using errcode = 'P0002'; end if;
  nuovo := case p_decision when 'approva' then case when r.visibility = 'riservata' then 'presa_in_carico' else 'pubblicata' end
                           when 'respingi' then 'respinta' when 'nascondi' then 'nascosta' else null end;
  if nuovo is null or (p_decision = 'approva' and r.status <> 'in_revisione') then raise exception 'decisione non valida' using errcode = '22023'; end if;
  update pulse.reports set status = nuovo, updated_at = now(), moderation_note = case when p_decision <> 'approva' then p_reason else moderation_note end where id = p_report;
  insert into pulse.status_history(target_type, target_id, from_status, to_status, actor_id, actor_role, reason) values ('report', p_report, r.status, nuovo, me.id, me.role, p_reason);
  insert into pulse.moderation_actions(actor_id, target_type, target_id, action, reason) values (me.id, 'report', p_report, p_decision, p_reason);
  perform pulse.audit('moderazione.' || p_decision, 'report', p_report::text, p_reason);
end $$;

-- Il registro è append-only: nessuno, nemmeno via funzione, può modificarlo o cancellarlo.
create function pulse.audit_immutable() returns trigger language plpgsql as $$ begin raise exception 'registro in sola aggiunta'; end $$;
create trigger audit_no_change before update or delete on pulse.audit_logs for each row execute function pulse.audit_immutable();

-- ============ Permessi: nulla di implicito ============
revoke all on all tables in schema pulse from anon, authenticated;
revoke all on all functions in schema pulse from public;
grant usage on schema pulse to authenticated;
grant select on pulse.profiles, pulse.reports, pulse.report_groups, pulse.proposals, pulse.proposal_support, pulse.initiatives, pulse.initiative_members,
  pulse.status_history, pulse.abuse_flags, pulse.moderation_actions, pulse.audit_logs, pulse.transizioni, pulse.reports_public, pulse.groups_public to authenticated;
grant insert on pulse.reports, pulse.proposals, pulse.initiative_members, pulse.abuse_flags to authenticated;
grant update on pulse.proposals to authenticated;
grant execute on function pulse.my_role, pulse.is_moderator, pulse.support_count, pulse.toggle_support, pulse.change_proposal_status, pulse.moderate_report to authenticated;

-- ============ Conservazione (tempi PROVVISORI da confermare con titolare e DPO) ============
create function pulse.purge_retention() returns void language sql security definer set search_path = pulse, pg_temp as $$
  delete from pulse.reports where status in ('ritirata','respinta') and updated_at < now() - interval '90 days';
$$;
-- Da pianificare con pg_cron solo dopo l'approvazione: select cron.schedule('pulse-retention', '0 3 * * *', 'select pulse.purge_retention()');
