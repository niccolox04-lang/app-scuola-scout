-- =============================================================
-- CAV-FC · Migrazione 0024 · Notifiche, preferenze e coda email
-- - Notifiche in-app create solo da trigger del database.
-- - Email: consenso esplicito (spento di default) e coda in uscita.
--   NESSUNA email parte da qui: serve una funzione di invio con SMTP/API
--   configurati (vedi docs/15-notifiche.md).
-- - Nella coda non si salva l'indirizzo: lo legge solo chi invia (service_role).
-- =============================================================

create table community.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  kind       text not null check (kind in ('announcement','callup','match','decision','admin')),
  title      text not null check (char_length(title) between 1 and 120),
  body       text not null check (char_length(body) <= 300),
  source_id  uuid,
  created_at timestamptz not null default now(),
  read_at    timestamptz
);
create index notifications_user_idx on community.notifications (user_id, created_at desc);
create index notifications_source_idx on community.notifications (source_id) where source_id is not null;

create table community.notification_preferences (
  user_id             uuid primary key references auth.users (id) on delete cascade,
  inapp_announcements boolean not null default true,
  inapp_callups       boolean not null default true,
  email_announcements boolean not null default false,
  email_callups       boolean not null default false,
  email_decisions     boolean not null default false,
  updated_at          timestamptz not null default now()
);

create table community.email_outbox (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  kind       text not null check (kind in ('announcement','callup','match','decision')),
  subject    text not null check (char_length(subject) between 1 and 140),
  body       text not null check (char_length(body) <= 300),
  source_id  uuid,
  status     text not null default 'pending' check (status in ('pending','sending','sent','failed','cancelled')),
  attempts   smallint not null default 0,
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  sent_at    timestamptz,
  last_error text check (char_length(last_error) <= 300)
);
create index email_outbox_pending_idx on community.email_outbox (created_at) where status in ('pending','sending');
create index email_outbox_user_idx on community.email_outbox (user_id);

-- Accesso diretto chiuso: tutto passa dalle funzioni
alter table community.notifications enable row level security;
alter table community.notification_preferences enable row level security;
alter table community.email_outbox enable row level security;
revoke all on community.notifications, community.notification_preferences, community.email_outbox from anon, authenticated;

-- I consensi alle email finiscono nello stesso registro degli altri consensi
alter table football.consent_log drop constraint consent_log_kind_check;
alter table football.consent_log add constraint consent_log_kind_check
  check (kind in ('publication','photo','email_announcements','email_callups','email_decisions'));

-- ---------- creazione (solo interna) ----------
create or replace function community.notify(p_user uuid, p_kind text, p_title text, p_body text, p_source uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  pref community.notification_preferences;
  v_inapp boolean := true;
  v_email boolean := false;
begin
  if p_user is null or not exists (select 1 from core.profiles where id = p_user and account_status = 'active') then
    return;
  end if;
  select * into pref from community.notification_preferences where user_id = p_user;
  if p_kind = 'announcement' then
    v_inapp := coalesce(pref.inapp_announcements, true);
    v_email := coalesce(pref.email_announcements, false);
  elsif p_kind in ('callup','match') then
    v_inapp := coalesce(pref.inapp_callups, true);
    v_email := coalesce(pref.email_callups, false);
  elsif p_kind = 'decision' then
    v_email := coalesce(pref.email_decisions, false);
  end if;
  if v_inapp then
    insert into community.notifications (user_id, kind, title, body, source_id)
    values (p_user, p_kind, left(p_title, 120), left(coalesce(p_body, ''), 300), p_source);
  end if;
  if v_email then
    insert into community.email_outbox (user_id, kind, subject, body, source_id)
    values (p_user, p_kind, left('CAV-FC · ' || p_title, 140), left(coalesce(p_body, ''), 300), p_source);
  end if;
end;
$$;

create or replace function community.notify_admins(p_title text, p_body text, p_except uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare r record;
begin
  for r in select user_id from core.user_roles where role = 'admin' and user_id is distinct from p_except loop
    perform community.notify(r.user_id, 'admin', p_title, p_body, null);
  end loop;
end;
$$;

create or replace function community.match_label(p_match uuid)
returns text language sql stable security definer set search_path = ''
as $$
  select h.name || ' – ' || a.name || ', ' || to_char(m.kickoff_at at time zone 'Europe/Rome', 'DD/MM "ore" HH24:MI')
  from football.matches m
  join football.teams h on h.id = m.home_team_id
  join football.teams a on a.id = m.away_team_id
  where m.id = p_match;
$$;

-- ---------- eventi ----------
create or replace function community.on_announcement()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare r record;
begin
  if tg_op = 'UPDATE' then
    if new.deleted_at is not null and old.deleted_at is null then
      delete from community.notifications where source_id = new.id;
      update community.email_outbox set status = 'cancelled' where source_id = new.id and status = 'pending';
    end if;
    return new;
  end if;
  for r in
    select p.id from core.profiles p
    where p.account_status = 'active' and p.nickname is not null and p.id <> new.author_id
      and (new.audience = 'all'
           or exists (select 1 from football.players fp where fp.user_id = p.id and fp.is_active)
           or exists (select 1 from core.user_roles ur where ur.user_id = p.id and ur.role in ('captain','coach','admin')))
  loop
    perform community.notify(r.id, 'announcement', new.title, left(new.body, 160), new.id);
  end loop;
  return new;
end;
$$;
create trigger announcements_notify after insert or update of deleted_at on community.announcements
  for each row execute function community.on_announcement();

create or replace function community.on_callup()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  c football.callups;
  v_user uuid;
begin
  if tg_op = 'DELETE' then c := old; else c := new; end if;
  -- Nessun avviso se la partita non esiste più o è già passata
  if not exists (select 1 from football.matches where id = c.match_id and kickoff_at > now()) then
    return null;
  end if;
  select user_id into v_user from football.players where id = c.player_id;
  if tg_op = 'INSERT' then
    perform community.notify(v_user, 'callup', 'Sei nella lista dei convocati',
      community.match_label(c.match_id) || '. Conferma la tua presenza.', c.match_id);
  else
    perform community.notify(v_user, 'callup', 'Convocazione annullata', community.match_label(c.match_id), c.match_id);
  end if;
  return null;
end;
$$;
create trigger callups_notify after insert or delete on football.callups
  for each row execute function community.on_callup();

create or replace function community.on_match_change()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_title text;
  r record;
begin
  if new.status is distinct from old.status and new.status::text = 'cancelled' then
    v_title := 'Partita annullata';
  elsif new.status is distinct from old.status and new.status::text = 'postponed' then
    v_title := 'Partita rinviata';
  elsif new.kickoff_at is distinct from old.kickoff_at and new.kickoff_at > now() then
    v_title := 'Nuovo orario della partita';
  else
    return null;
  end if;
  for r in
    select p.user_id from football.callups c join football.players p on p.id = c.player_id
    where c.match_id = new.id and p.user_id is not null
  loop
    perform community.notify(r.user_id, 'match', v_title, community.match_label(new.id), new.id);
  end loop;
  return null;
end;
$$;
create trigger matches_notify after update of status, kickoff_at on football.matches
  for each row execute function community.on_match_change();

create or replace function community.on_user_role()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  c core.user_roles;
  v_label text;
begin
  if tg_op = 'DELETE' then c := old; else c := new; end if;
  v_label := case c.role::text when 'captain' then 'Capitano' when 'coach' then 'Coach' when 'admin' then 'Amministratore' end;
  if v_label is null or not exists (select 1 from auth.users where id = c.user_id) then
    return null;
  end if;
  if tg_op = 'INSERT' then
    perform community.notify(c.user_id, 'decision', 'Nuovo ruolo: ' || v_label, 'Trovi le nuove funzioni nella Home.', null);
  else
    perform community.notify(c.user_id, 'decision', 'Ruolo rimosso: ' || v_label, 'Le funzioni collegate non sono più disponibili.', null);
  end if;
  return null;
end;
$$;
create trigger user_roles_notify after insert or delete on core.user_roles
  for each row execute function community.on_user_role();

create or replace function community.on_role_request()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform community.notify_admins('Nuova richiesta di ruolo', 'C''è una richiesta da esaminare nella console.', new.user_id);
  elsif new.status::text = 'rejected' and old.status::text = 'pending' then
    perform community.notify(new.user_id, 'decision', 'Richiesta di ruolo non accolta', coalesce(new.decision_note, ''), null);
  end if;
  return null;
end;
$$;
create trigger role_requests_notify after insert or update of status on core.role_requests
  for each row execute function community.on_role_request();

create or replace function community.on_player_claim()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform community.notify_admins('Nuova richiesta giocatore', 'C''è un''adesione da esaminare nella console.', new.user_id);
  elsif old.status::text = 'pending' and new.status::text = 'approved' then
    perform community.notify(new.user_id, 'decision', 'Sei stato riconosciuto come giocatore',
      'Completa la scheda nell''Area giocatore. La pubblicazione resta una tua scelta.', null);
  elsif old.status::text = 'pending' and new.status::text = 'rejected' then
    perform community.notify(new.user_id, 'decision', 'Richiesta giocatore non accolta', coalesce(new.decision_note, ''), null);
  end if;
  return null;
end;
$$;
create trigger player_claims_notify after insert or update of status on football.player_claims
  for each row execute function community.on_player_claim();

create or replace function community.on_publication_gate()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.publication_allowed is distinct from old.publication_allowed and new.user_id is not null then
    perform community.notify(new.user_id, 'decision',
      case when new.publication_allowed then 'Pubblicazione del profilo autorizzata' else 'Autorizzazione alla pubblicazione ritirata' end,
      case when new.publication_allowed then 'Ora puoi decidere se pubblicare la tua scheda.' else 'La tua scheda non è visibile ad altri.' end,
      null);
  end if;
  return null;
end;
$$;
create trigger players_publication_notify after update of publication_allowed on football.players
  for each row execute function community.on_publication_gate();

-- ---------- funzioni dell'utente ----------
create or replace function community.my_notifications(p_limit integer)
returns table (id uuid, kind text, title text, body text, created_at timestamptz, is_read boolean)
language sql stable security definer set search_path = ''
as $$
  select n.id, n.kind, n.title, n.body, n.created_at, n.read_at is not null
  from community.notifications n
  where n.user_id = (select auth.uid())
  order by n.created_at desc
  limit least(greatest(coalesce(p_limit, 30), 1), 100);
$$;

create or replace function community.unread_notifications()
returns integer language sql stable security definer set search_path = ''
as $$
  select count(*)::integer from community.notifications
  where user_id = (select auth.uid()) and read_at is null;
$$;

-- p_ids null = tutte. Coglie l'occasione per eliminare le proprie notifiche più vecchie di 90 giorni.
create or replace function community.mark_notifications_read(p_ids uuid[])
returns void language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'Non autenticato' using errcode = '42501'; end if;
  update community.notifications set read_at = now()
   where user_id = v_uid and read_at is null and (p_ids is null or id = any (p_ids));
  delete from community.notifications where user_id = v_uid and created_at < now() - interval '90 days';
end;
$$;

create or replace function community.get_notification_preferences()
returns table (inapp_announcements boolean, inapp_callups boolean,
               email_announcements boolean, email_callups boolean, email_decisions boolean)
language sql stable security definer set search_path = ''
as $$
  select coalesce(p.inapp_announcements, true), coalesce(p.inapp_callups, true),
         coalesce(p.email_announcements, false), coalesce(p.email_callups, false), coalesce(p.email_decisions, false)
  from (select (select auth.uid()) as uid) me
  left join community.notification_preferences p on p.user_id = me.uid
  where me.uid is not null;
$$;

create or replace function community.set_notification_preferences(
  p_inapp_announcements boolean, p_inapp_callups boolean,
  p_email_announcements boolean, p_email_callups boolean, p_email_decisions boolean,
  p_document_version text
)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  old community.notification_preferences;
  r record;
begin
  if v_uid is null then raise exception 'Non autenticato' using errcode = '42501'; end if;
  if p_inapp_announcements is null or p_inapp_callups is null or p_email_announcements is null
     or p_email_callups is null or p_email_decisions is null then
    raise exception 'Preferenze incomplete' using errcode = '22023';
  end if;
  if p_document_version is null or p_document_version !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}(-v[0-9]{1,3})?$' then
    raise exception 'Versione del documento non valida' using errcode = '22023';
  end if;

  insert into community.notification_preferences (user_id) values (v_uid) on conflict (user_id) do nothing;
  select * into old from community.notification_preferences where user_id = v_uid for update;

  update community.notification_preferences set
    inapp_announcements = p_inapp_announcements, inapp_callups = p_inapp_callups,
    email_announcements = p_email_announcements, email_callups = p_email_callups,
    email_decisions = p_email_decisions, updated_at = now()
  where user_id = v_uid;

  -- Ogni cambio di consenso email viene registrato; la revoca annulla le email in coda
  for r in select * from (values
      ('email_announcements', old.email_announcements, p_email_announcements, array['announcement']),
      ('email_callups', old.email_callups, p_email_callups, array['callup','match']),
      ('email_decisions', old.email_decisions, p_email_decisions, array['decision'])
    ) as t(kind, was, is_now, mail_kinds)
  loop
    if r.was is distinct from r.is_now then
      insert into football.consent_log (user_id, kind, action, document_version)
      values (v_uid, r.kind, case when r.is_now then 'grant' else 'revoke' end, p_document_version);
      if not r.is_now then
        update community.email_outbox set status = 'cancelled'
         where user_id = v_uid and status = 'pending' and kind = any (r.mail_kinds);
      end if;
    end if;
  end loop;
end;
$$;

-- ---------- funzioni del servizio di invio (solo service_role) ----------
create or replace function community.claim_emails(p_limit integer)
returns table (id bigint, email text, subject text, body text)
language plpgsql security definer set search_path = ''
as $$
begin
  -- Le email vecchie non si spediscono: evita raffiche quando l'invio viene attivato
  update community.email_outbox o set status = 'cancelled'
   where o.status = 'pending' and o.created_at < now() - interval '48 hours';

  return query
  with batch as (
    select o.id from community.email_outbox o
    join core.profiles p on p.id = o.user_id and p.account_status = 'active'
    join community.notification_preferences np on np.user_id = o.user_id
      and case o.kind when 'announcement' then np.email_announcements
                      when 'decision' then np.email_decisions
                      else np.email_callups end
    where (o.status = 'pending' or (o.status = 'sending' and o.claimed_at < now() - interval '10 minutes'))
      and o.attempts < 3
    order by o.created_at
    limit least(greatest(coalesce(p_limit, 20), 1), 50)
    for update of o skip locked
  ), claimed as (
    update community.email_outbox o set status = 'sending', claimed_at = now(), attempts = o.attempts + 1
    from batch where o.id = batch.id
    returning o.id, o.user_id, o.subject, o.body
  )
  select c.id, u.email::text, c.subject, c.body
  from claimed c join auth.users u on u.id = c.user_id and u.email_confirmed_at is not null;
end;
$$;

create or replace function community.mark_email(p_id bigint, p_ok boolean, p_error text)
returns void language sql security definer set search_path = ''
as $$
  update community.email_outbox set
    status = case when p_ok then 'sent' when attempts >= 3 then 'failed' else 'pending' end,
    sent_at = case when p_ok then now() end,
    last_error = case when p_ok then null else left(p_error, 300) end
  where id = p_id and status = 'sending';
$$;

-- ---------- wrapper pubblici ----------
create or replace function public.my_notifications(p_limit integer)
returns table (id uuid, kind text, title text, body text, created_at timestamptz, is_read boolean)
language sql stable set search_path = '' as $$ select * from community.my_notifications(p_limit); $$;
create or replace function public.unread_notifications() returns integer
language sql stable set search_path = '' as $$ select community.unread_notifications(); $$;
create or replace function public.mark_notifications_read(p_ids uuid[]) returns void
language sql set search_path = '' as $$ select community.mark_notifications_read(p_ids); $$;
create or replace function public.get_notification_preferences()
returns table (inapp_announcements boolean, inapp_callups boolean,
               email_announcements boolean, email_callups boolean, email_decisions boolean)
language sql stable set search_path = '' as $$ select * from community.get_notification_preferences(); $$;
create or replace function public.set_notification_preferences(
  p_inapp_announcements boolean, p_inapp_callups boolean,
  p_email_announcements boolean, p_email_callups boolean, p_email_decisions boolean, p_document_version text
) returns void
language sql set search_path = '' as $$
  select community.set_notification_preferences(p_inapp_announcements, p_inapp_callups,
    p_email_announcements, p_email_callups, p_email_decisions, p_document_version); $$;
create or replace function public.service_claim_emails(p_limit integer)
returns table (id bigint, email text, subject text, body text)
language sql set search_path = '' as $$ select * from community.claim_emails(p_limit); $$;
create or replace function public.service_mark_email(p_id bigint, p_ok boolean, p_error text) returns void
language sql set search_path = '' as $$ select community.mark_email(p_id, p_ok, p_error); $$;

-- ---------- privilegi ----------
grant usage on schema community to authenticated, service_role;
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig, p.proname from pg_proc p
    where p.pronamespace::regnamespace::text in ('community','public')
      and p.proname in ('notify','notify_admins','match_label','on_announcement','on_callup','on_match_change',
        'on_user_role','on_role_request','on_player_claim','on_publication_gate','my_notifications',
        'unread_notifications','mark_notifications_read','get_notification_preferences',
        'set_notification_preferences','claim_emails','mark_email','service_claim_emails','service_mark_email')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', r.sig);
    if r.proname in ('my_notifications','unread_notifications','mark_notifications_read',
                     'get_notification_preferences','set_notification_preferences') then
      execute format('grant execute on function %s to authenticated', r.sig);
    elsif r.proname in ('claim_emails','mark_email','service_claim_emails','service_mark_email') then
      execute format('grant execute on function %s to service_role', r.sig);
    end if;
  end loop;
end $$;
