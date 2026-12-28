-- =============================================================
-- CAV-FC · Migrazione 0029 · Fan-Cam: abilitazione e autorizzazioni della diretta
-- NESSUN SERVIZIO VIDEO È COLLEGATO. Qui vive solo il quadro di permessi: chi può
-- trasmettere, quando, per quanto e per quanti spettatori. L'accesso pubblico è spento
-- da un interruttore che solo un amministratore con secondo fattore può accendere.
-- Nessuna registrazione, nessuna chiave di trasmissione in questo database.
-- =============================================================

create table football.app_flags (
  key        text primary key check (key in ('fancam_public')),
  enabled    boolean not null default false,
  note       text check (char_length(note) <= 300),
  updated_by uuid,
  updated_at timestamptz not null default now()
);
insert into football.app_flags (key, enabled) values ('fancam_public', false);

create table football.broadcasts (
  match_id           uuid primary key references football.matches (id) on delete cascade,
  broadcaster_id     uuid not null references auth.users (id) on delete cascade,
  state              text not null default 'enabled' check (state in ('enabled','live','ended','stopped')),
  authorization_note text not null check (char_length(authorization_note) between 10 and 300),
  max_minutes        smallint not null check (max_minutes between 10 and 180),
  max_viewers        smallint not null check (max_viewers between 1 and 500),
  enabled_by         uuid not null,
  enabled_at         timestamptz not null default now(),
  accepted_at        timestamptz,
  accepted_version   text,
  started_at         timestamptz,
  ended_at           timestamptz,
  stopped_by         uuid,
  stop_reason        text check (char_length(stop_reason) <= 200)
);

create table football.broadcast_viewers (
  match_id     uuid not null references football.broadcasts (match_id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  last_seen_at timestamptz not null default now(),
  primary key (match_id, user_id)
);

alter table football.app_flags enable row level security;
alter table football.broadcasts enable row level security;
alter table football.broadcast_viewers enable row level security;
revoke all on football.app_flags, football.broadcasts, football.broadcast_viewers from anon, authenticated;

create or replace function football.fancam_is_live(b football.broadcasts)
returns boolean language sql stable set search_path = ''
as $$ select b.state = 'live' and now() < b.started_at + make_interval(mins => b.max_minutes::int); $$;

create or replace function football.admin_set_fancam_public(p_on boolean, p_note text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  perform core.require_admin_mfa();
  if p_on and char_length(btrim(coalesce(p_note, ''))) < 20 then
    raise exception 'Descrivi le autorizzazioni raccolte (almeno 20 caratteri)' using errcode = '22023';
  end if;
  update football.app_flags set enabled = p_on, note = nullif(btrim(coalesce(p_note, '')), ''),
    updated_by = (select auth.uid()), updated_at = now() where key = 'fancam_public';
  if not p_on then
    update football.broadcasts set state = 'stopped', ended_at = now(), stopped_by = (select auth.uid()),
      stop_reason = 'Dirette disattivate' where state = 'live';
  end if;
  perform security.log_event('fancam.public_switch', 'app_flag', 'fancam_public', jsonb_build_object('on', p_on));
end;
$$;

create or replace function football.fancam_enable(
  p_match uuid, p_nickname text, p_note text, p_max_minutes smallint, p_max_viewers smallint
)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_user uuid; v_state text;
begin
  if not core.is_staff() then raise exception 'Operazione riservata allo staff' using errcode = '42501'; end if;
  if not exists (select 1 from football.matches where id = p_match
                 and status in ('scheduled','predictions_open','live','half_time')) then
    raise exception 'La diretta si abilita solo per partite da giocare o in corso' using errcode = 'P0002';
  end if;
  select id into v_user from core.profiles
    where lower(nickname) = lower(btrim(coalesce(p_nickname, ''))) and account_status = 'active';
  if v_user is null then raise exception 'Nessun utente attivo con questo nickname' using errcode = 'P0002'; end if;
  if char_length(btrim(coalesce(p_note, ''))) < 10 then
    raise exception 'Indica quali autorizzazioni sono state raccolte' using errcode = '22023';
  end if;
  select state into v_state from football.broadcasts where match_id = p_match for update;
  if v_state = 'live' then raise exception 'Interrompi prima la diretta in corso' using errcode = '42501'; end if;
  delete from football.broadcasts where match_id = p_match;
  insert into football.broadcasts (match_id, broadcaster_id, authorization_note, max_minutes, max_viewers, enabled_by)
  values (p_match, v_user, btrim(p_note), p_max_minutes, p_max_viewers, (select auth.uid()));
  perform community.notify(v_user, 'decision', 'Sei stato scelto per la Fan-Cam',
    community.match_label(p_match) || '. Apri la partita per leggere le regole e accettare.', p_match);
  perform security.log_event('fancam.enabled', 'match', p_match::text, '{}'::jsonb);
end;
$$;

create or replace function football.fancam_accept(p_match uuid, p_version text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if char_length(coalesce(p_version, '')) not between 1 and 40 then
    raise exception 'Versione delle regole mancante' using errcode = '22023';
  end if;
  update football.broadcasts set accepted_at = now(), accepted_version = p_version
  where match_id = p_match and broadcaster_id = (select auth.uid()) and state = 'enabled';
  if not found then raise exception 'Non sei l''operatore di questa diretta' using errcode = '42501'; end if;
  perform security.log_event('fancam.accepted', 'match', p_match::text, jsonb_build_object('version', p_version));
end;
$$;

create or replace function football.fancam_start(p_match uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare b football.broadcasts; m football.matches;
begin
  select * into b from football.broadcasts where match_id = p_match for update;
  if b.match_id is null or b.broadcaster_id is distinct from (select auth.uid()) or not core.has_class((select auth.uid())) then
    raise exception 'Non sei l''operatore di questa diretta' using errcode = '42501';
  end if;
  if not (select enabled from football.app_flags where key = 'fancam_public') then
    raise exception 'Le dirette non sono attive: manca l''autorizzazione dell''amministratore' using errcode = '42501';
  end if;
  if b.state <> 'enabled' or b.accepted_at is null then
    raise exception 'Accetta le regole; dopo un''interruzione serve una nuova abilitazione' using errcode = '42501';
  end if;
  select * into m from football.matches where id = p_match;
  if m.status not in ('scheduled','predictions_open','live','half_time')
     or now() not between m.kickoff_at - interval '30 minutes' and m.kickoff_at + interval '3 hours' then
    raise exception 'La diretta si può avviare solo a ridosso della partita' using errcode = '42501';
  end if;
  update football.broadcasts set state = 'live', started_at = now() where match_id = p_match;
  perform security.log_event('fancam.started', 'match', p_match::text, '{}'::jsonb);
end;
$$;

-- Stop immediato: operatore o staff. Funziona sempre, anche a interruttore spento.
create or replace function football.fancam_stop(p_match uuid, p_reason text)
returns void language plpgsql security definer set search_path = ''
as $$
declare b football.broadcasts; v_uid uuid := (select auth.uid());
begin
  select * into b from football.broadcasts where match_id = p_match for update;
  if b.match_id is null or not (b.broadcaster_id = v_uid or core.is_staff()) then
    raise exception 'Operazione riservata a operatore e staff' using errcode = '42501';
  end if;
  if b.state in ('ended','stopped') then return; end if;
  update football.broadcasts set
    state = case when b.broadcaster_id = v_uid then 'ended' else 'stopped' end,
    ended_at = now(), stopped_by = v_uid, stop_reason = left(nullif(btrim(coalesce(p_reason, '')), ''), 200)
  where match_id = p_match;
  delete from football.broadcast_viewers where match_id = p_match;
  perform security.log_event('fancam.stopped', 'match', p_match::text, '{}'::jsonb);
end;
$$;

-- Ingresso di uno spettatore, con limite di posti. Il futuro servizio video dovrà
-- rilasciare l'indirizzo firmato solo dopo questa funzione.
create or replace function football.fancam_join(p_match uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare b football.broadcasts; v_uid uuid := (select auth.uid());
begin
  if not core.has_class(v_uid) then
    raise exception 'Completa il profilo con la classe per guardare' using errcode = '42501';
  end if;
  select * into b from football.broadcasts where match_id = p_match for update;
  if b.match_id is null or not football.fancam_is_live(b)
     or not (select enabled from football.app_flags where key = 'fancam_public') then
    raise exception 'Nessuna diretta in corso' using errcode = 'P0002';
  end if;
  delete from football.broadcast_viewers where match_id = p_match and last_seen_at < now() - interval '1 minute';
  if not exists (select 1 from football.broadcast_viewers where match_id = p_match and user_id = v_uid)
     and (select count(*) from football.broadcast_viewers where match_id = p_match) >= b.max_viewers then
    raise exception 'Posti esauriti per questa diretta' using errcode = '53400';
  end if;
  insert into football.broadcast_viewers (match_id, user_id) values (p_match, v_uid)
  on conflict (match_id, user_id) do update set last_seen_at = now();
end;
$$;

create or replace function football.fancam_report(p_match uuid, p_reason text)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid());
begin
  if not core.has_class(v_uid) then raise exception 'Accesso richiesto' using errcode = '42501'; end if;
  if not exists (select 1 from football.broadcasts where match_id = p_match) then
    raise exception 'Nessuna diretta per questa partita' using errcode = 'P0002';
  end if;
  if exists (select 1 from community.reports where reporter_id = v_uid and target_id = 'diretta:' || p_match and status = 'open') then
    raise exception 'Hai già segnalato questa diretta' using errcode = '23505';
  end if;
  insert into community.reports (reporter_id, target_type, target_id, reason)
  values (v_uid, 'other', 'diretta:' || p_match, btrim(p_reason));
  perform community.notify_admins('Segnalazione Fan-Cam', community.match_label(p_match), v_uid);
end;
$$;

create or replace function football.fancam_status(p_match uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_staff boolean := core.is_staff();
  b football.broadcasts;
  v_public boolean;
  v_op boolean;
begin
  if v_uid is null or not exists (select 1 from core.profiles where id = v_uid and account_status = 'active') then
    raise exception 'Accesso richiesto' using errcode = '42501';
  end if;
  select enabled into v_public from football.app_flags where key = 'fancam_public';
  select * into b from football.broadcasts where match_id = p_match;
  v_op := b.match_id is not null and b.broadcaster_id = v_uid;
  return jsonb_build_object(
    'public', v_public,
    'state', case when b.match_id is null then 'off'
                  when b.state = 'live' and not football.fancam_is_live(b) then 'ended'
                  else b.state end,
    'operator', coalesce(v_op, false),
    'accepted', b.accepted_at is not null,
    'can_manage', v_staff,
    'max_minutes', b.max_minutes, 'max_viewers', b.max_viewers, 'started_at', b.started_at,
    'operator_name', case when v_staff then (select nickname from core.profiles where id = b.broadcaster_id) end,
    'authorization_note', case when v_staff then b.authorization_note end,
    'viewers', case when v_staff or v_op then (select count(*) from football.broadcast_viewers w
        where w.match_id = p_match and w.last_seen_at > now() - interval '1 minute') end
  );
end;
$$;

create or replace function football.fancam_cleanup()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  delete from football.broadcasts where broadcaster_id = new.id;
  delete from football.broadcast_viewers where user_id = new.id;
  return null;
end;
$$;
create trigger profiles_fancam_cleanup after update of account_status on core.profiles
  for each row when (new.account_status::text <> 'active') execute function football.fancam_cleanup();

create or replace function public.admin_set_fancam_public(p_on boolean, p_note text) returns void language sql set search_path = ''
as $$ select football.admin_set_fancam_public(p_on, p_note); $$;
create or replace function public.fancam_enable(p_match uuid, p_nickname text, p_note text, p_max_minutes smallint, p_max_viewers smallint)
returns void language sql set search_path = ''
as $$ select football.fancam_enable(p_match, p_nickname, p_note, p_max_minutes, p_max_viewers); $$;
create or replace function public.fancam_accept(p_match uuid, p_version text) returns void language sql set search_path = ''
as $$ select football.fancam_accept(p_match, p_version); $$;
create or replace function public.fancam_start(p_match uuid) returns void language sql set search_path = ''
as $$ select football.fancam_start(p_match); $$;
create or replace function public.fancam_stop(p_match uuid, p_reason text) returns void language sql set search_path = ''
as $$ select football.fancam_stop(p_match, p_reason); $$;
create or replace function public.fancam_join(p_match uuid) returns void language sql set search_path = ''
as $$ select football.fancam_join(p_match); $$;
create or replace function public.fancam_report(p_match uuid, p_reason text) returns void language sql set search_path = ''
as $$ select football.fancam_report(p_match, p_reason); $$;
create or replace function public.fancam_status(p_match uuid) returns jsonb language sql stable set search_path = ''
as $$ select football.fancam_status(p_match); $$;

grant usage on schema football to authenticated;
revoke all on function football.fancam_cleanup() from public, anon, authenticated;
revoke all on function football.fancam_is_live(football.broadcasts) from public, anon, authenticated;
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig from pg_proc p
    where p.pronamespace::regnamespace::text in ('football','public')
      and (p.proname like 'fancam\_%' or p.proname = 'admin_set_fancam_public')
      and p.proname not in ('fancam_cleanup','fancam_is_live')
  loop
    execute format('revoke execute on function %s from public, anon', r.sig);
    execute format('grant execute on function %s to authenticated', r.sig);
  end loop;
end $$;
