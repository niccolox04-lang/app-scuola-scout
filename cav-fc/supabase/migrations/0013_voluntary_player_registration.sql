-- =============================================================
-- CAV-FC · Migrazione 0013 · Adesione volontaria dei giocatori
-- Stato: SCRITTA, NON ESEGUITA.
-- Decisioni: D-021 (la rosa pubblica contiene solo giocatori collegati,
--   approvati e pubblicati volontariamente), D-022 (approvazione e
--   pubblicazione sono atti separati), D-023 (dati sportivi ufficiali
--   gestiti solo dallo staff), D-024 (consensi registrati con versione).
-- =============================================================

-- -------------------------------------------------------------
-- 0. Scritture dirette chiuse: tutto passa dalle funzioni
-- -------------------------------------------------------------
revoke insert, update, delete on football.teams, football.matches,
  football.players, football.match_events from authenticated;

-- -------------------------------------------------------------
-- 1. Scelta del visitatore sull'adesione (popup iniziale)
-- -------------------------------------------------------------
alter table core.profiles
  add column if not exists player_intent text not null default 'undecided'
    check (player_intent in ('undecided', 'player', 'fan')),
  add column if not exists player_intent_at timestamptz;

-- Protezione dei campi: aggiornata per includere l'intento (solo tramite funzione)
create or replace function core.protect_profile_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_class_ok  boolean := coalesce(current_setting('cav.class_assignment', true), '') = 'on';
  v_nick_ok   boolean := coalesce(current_setting('cav.nickname_assignment', true), '') = 'on';
  v_intent_ok boolean := coalesce(current_setting('cav.intent_assignment', true), '') = 'on';
begin
  if new.id is distinct from old.id then
    raise exception 'Campo protetto' using errcode = '42501';
  end if;
  if not core.has_role('admin') then
    if (new.class_year is distinct from old.class_year
        or new.class_section is distinct from old.class_section) and not v_class_ok then
      raise exception 'Campo protetto' using errcode = '42501';
    end if;
    if new.nickname is distinct from old.nickname and not v_nick_ok then
      raise exception 'Campo protetto' using errcode = '42501';
    end if;
    if (new.player_intent is distinct from old.player_intent
        or new.player_intent_at is distinct from old.player_intent_at) and not v_intent_ok then
      raise exception 'Campo protetto' using errcode = '42501';
    end if;
    if new.account_status is distinct from old.account_status then
      raise exception 'Campo protetto' using errcode = '42501';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

-- -------------------------------------------------------------
-- 2. Collegamento giocatore, richieste, profilo sportivo, consensi
-- -------------------------------------------------------------
alter table football.players
  add column if not exists user_id uuid unique references auth.users (id) on delete set null;

create type football.claim_status as enum ('pending', 'approved', 'rejected', 'withdrawn');

create table football.player_claims (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  status        football.claim_status not null default 'pending',
  player_id     uuid references football.players (id) on delete set null,
  requested_at  timestamptz not null default now(),
  decided_at    timestamptz,
  decided_by    uuid references auth.users (id) on delete set null,
  decision_note text check (char_length(decision_note) <= 300),
  constraint approved_has_player check (status <> 'approved' or player_id is not null),
  constraint decided_consistency check (
    status in ('pending', 'withdrawn')
    or (decided_at is not null and decision_note is not null and char_length(trim(decision_note)) >= 3)
  )
);

-- Una sola richiesta aperta per utente
create unique index player_claims_one_pending
  on football.player_claims (user_id) where status = 'pending';
create index player_claims_user_idx on football.player_claims (user_id, requested_at desc);

create table football.player_profiles (
  player_id       uuid primary key references football.players (id) on delete cascade,
  sports_name     text check (char_length(sports_name) between 2 and 30),
  secondary_role  text check (secondary_role in ('GK', 'DEF', 'MID', 'FWD')),
  height_cm       smallint check (height_cm between 120 and 230),
  preferred_foot  text check (preferred_foot in ('left', 'right', 'both')),
  traits          text check (char_length(traits) <= 200),
  bio             text check (char_length(bio) <= 400),
  photo_path      text check (char_length(photo_path) <= 200),
  photo_consent_at timestamptz,
  is_published    boolean not null default false,
  published_at    timestamptz,
  updated_at      timestamptz not null default now(),
  constraint photo_requires_consent check (photo_path is null or photo_consent_at is not null),
  constraint published_has_time check (is_published = (published_at is not null))
);

create table football.consent_log (
  id               bigint generated always as identity primary key,
  user_id          uuid not null references auth.users (id) on delete cascade,
  kind             text not null check (kind in ('publication', 'photo')),
  action           text not null check (action in ('grant', 'revoke')),
  document_version text not null check (char_length(document_version) between 1 and 40),
  created_at       timestamptz not null default now()
);
create index consent_log_user_idx on football.consent_log (user_id, created_at);

-- Accesso diretto chiuso: i dati passano solo dalle funzioni
alter table football.player_claims enable row level security;
alter table football.player_profiles enable row level security;
alter table football.consent_log enable row level security;
revoke all on football.player_claims, football.player_profiles, football.consent_log from anon, authenticated;

-- -------------------------------------------------------------
-- 3. Funzioni del giocatore
-- -------------------------------------------------------------
create or replace function football.my_player_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id from football.players p
  where p.user_id = (select auth.uid()) and p.is_active;
$$;

create or replace function core.set_player_intent(p_intent text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_linked boolean;
begin
  if v_uid is null then
    raise exception 'Non autenticato' using errcode = '42501';
  end if;
  if not core.has_class(v_uid) then
    raise exception 'Completa prima la classe' using errcode = '42501';
  end if;
  if p_intent not in ('player', 'fan') then
    raise exception 'Scelta non valida' using errcode = '22023';
  end if;

  v_linked := exists (select 1 from football.players where user_id = v_uid);
  if p_intent = 'fan' and v_linked then
    raise exception 'Hai un profilo giocatore collegato: usa la procedura di ritiro' using errcode = '42501';
  end if;

  perform set_config('cav.intent_assignment', 'on', true);
  update core.profiles
     set player_intent = p_intent, player_intent_at = now()
   where id = v_uid;

  if p_intent = 'player' and not v_linked and not exists (
    select 1 from football.player_claims where user_id = v_uid and status = 'pending'
  ) then
    insert into football.player_claims (user_id) values (v_uid);
  end if;
  if p_intent = 'fan' then
    update football.player_claims set status = 'withdrawn'
     where user_id = v_uid and status = 'pending';
  end if;

  perform security.log_event('player.intent', 'user', v_uid::text,
    jsonb_build_object('intent', p_intent));
  return p_intent;
end;
$$;

create or replace function core.my_player_state()
returns table (intent text, claim_status text, linked boolean, claim_note text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_intent text;
  v_status text;
  v_note   text;
begin
  if v_uid is null then
    raise exception 'Non autenticato' using errcode = '42501';
  end if;
  select pr.player_intent into v_intent from core.profiles pr where pr.id = v_uid;
  if not found then
    raise exception 'Profilo non trovato' using errcode = 'P0002';
  end if;
  select c.status::text, c.decision_note into v_status, v_note
  from football.player_claims c
  where c.user_id = v_uid
  order by c.requested_at desc
  limit 1;

  return query select v_intent, coalesce(v_status, 'none'),
    exists (select 1 from football.players p where p.user_id = v_uid), v_note;
end;
$$;

-- Ritiro: annulla la richiesta in attesa, oppure scollega il profilo e cancella i dati facoltativi.
-- Il record sportivo ufficiale dello staff resta, senza collegamento all'account.
create or replace function football.withdraw_my_participation()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_pid   uuid;
begin
  if v_uid is null then
    raise exception 'Non autenticato' using errcode = '42501';
  end if;

  select p.id into v_pid from football.players p where p.user_id = v_uid;

  perform set_config('cav.intent_assignment', 'on', true);

  if v_pid is not null then
    if exists (select 1 from football.player_profiles where player_id = v_pid and is_published) then
      insert into football.consent_log (user_id, kind, action, document_version)
      values (v_uid, 'publication', 'revoke', 'ritiro-v1');
    end if;
    if exists (select 1 from football.player_profiles where player_id = v_pid and photo_consent_at is not null) then
      insert into football.consent_log (user_id, kind, action, document_version)
      values (v_uid, 'photo', 'revoke', 'ritiro-v1');
    end if;
    delete from football.player_profiles where player_id = v_pid;
    update football.players set user_id = null where id = v_pid;
    update football.player_claims set status = 'withdrawn'
     where user_id = v_uid and status = 'approved';
  end if;

  update football.player_claims set status = 'withdrawn'
   where user_id = v_uid and status = 'pending';

  update core.profiles
     set player_intent = 'fan', player_intent_at = now()
   where id = v_uid;

  perform security.log_event('player.withdrawn', 'user', v_uid::text,
    jsonb_build_object('had_link', v_pid is not null));
end;
$$;

create or replace function football.get_my_player_profile()
returns table (
  player_id uuid, display_name text, shirt_number smallint, role text,
  sports_name text, secondary_role text, height_cm smallint, preferred_foot text,
  traits text, bio text, is_published boolean, published_at timestamptz, photo_consent boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_pid uuid := football.my_player_id();
begin
  if v_pid is null then
    return;
  end if;
  return query
  select p.id, p.display_name, p.shirt_number, p.role,
         pp.sports_name, pp.secondary_role, pp.height_cm, pp.preferred_foot,
         pp.traits, pp.bio, pp.is_published, pp.published_at,
         (pp.photo_consent_at is not null)
  from football.players p
  join football.player_profiles pp on pp.player_id = p.id
  where p.id = v_pid;
end;
$$;

create or replace function football.save_my_player_profile(
  p_sports_name text, p_secondary_role text, p_height_cm integer,
  p_preferred_foot text, p_traits text, p_bio text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pid    uuid := football.my_player_id();
  v_sports text := nullif(trim(p_sports_name), '');
  v_traits text := nullif(trim(p_traits), '');
  v_bio    text := nullif(trim(p_bio), '');
begin
  if v_pid is null then
    raise exception 'Nessun profilo giocatore collegato' using errcode = '42501';
  end if;
  if v_sports is not null and char_length(v_sports) not between 2 and 30 then
    raise exception 'Il nome sportivo deve avere da 2 a 30 caratteri' using errcode = '22023';
  end if;
  if p_secondary_role is not null and p_secondary_role not in ('GK', 'DEF', 'MID', 'FWD') then
    raise exception 'Ruolo secondario non valido' using errcode = '22023';
  end if;
  if p_height_cm is not null and p_height_cm not between 120 and 230 then
    raise exception 'Altezza fuori intervallo (120–230 cm)' using errcode = '22023';
  end if;
  if p_preferred_foot is not null and p_preferred_foot not in ('left', 'right', 'both') then
    raise exception 'Piede preferito non valido' using errcode = '22023';
  end if;
  if v_traits is not null and char_length(v_traits) > 200 then
    raise exception 'Le caratteristiche superano 200 caratteri' using errcode = '22023';
  end if;
  if v_bio is not null and char_length(v_bio) > 400 then
    raise exception 'La presentazione supera 400 caratteri' using errcode = '22023';
  end if;

  -- La pubblicazione non cambia qui: è un atto separato (D-022)
  insert into football.player_profiles
    (player_id, sports_name, secondary_role, height_cm, preferred_foot, traits, bio)
  values
    (v_pid, v_sports, p_secondary_role, p_height_cm::smallint, p_preferred_foot, v_traits, v_bio)
  on conflict (player_id) do update set
    sports_name = excluded.sports_name,
    secondary_role = excluded.secondary_role,
    height_cm = excluded.height_cm,
    preferred_foot = excluded.preferred_foot,
    traits = excluded.traits,
    bio = excluded.bio,
    updated_at = now();

  perform security.log_event('player.profile_saved', 'player', v_pid::text, '{}'::jsonb);
end;
$$;

create or replace function football.set_my_publication(
  p_publish boolean, p_confirmed boolean, p_document_version text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_pid uuid := football.my_player_id();
begin
  if v_pid is null then
    raise exception 'Nessun profilo giocatore collegato' using errcode = '42501';
  end if;
  if p_document_version is null
     or p_document_version !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}(-v[0-9]{1,3})?$' then
    raise exception 'Versione del documento non valida' using errcode = '22023';
  end if;
  if p_publish then
    if not coalesce(p_confirmed, false) then
      raise exception 'Conferma la pubblicazione per continuare' using errcode = '22023';
    end if;
    if not exists (
      select 1 from football.player_profiles pp
      where pp.player_id = v_pid and pp.sports_name is not null
    ) then
      raise exception 'Inserisci il nome sportivo prima di pubblicare' using errcode = '22023';
    end if;
  end if;

  update football.player_profiles
     set is_published = p_publish,
         published_at = case when p_publish then now() else null end,
         updated_at = now()
   where player_id = v_pid;

  insert into football.consent_log (user_id, kind, action, document_version)
  values (v_uid, 'publication', case when p_publish then 'grant' else 'revoke' end, p_document_version);

  perform security.log_event('player.publication', 'player', v_pid::text,
    jsonb_build_object('published', p_publish));
end;
$$;

create or replace function football.set_my_photo_consent(p_grant boolean, p_document_version text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_pid uuid := football.my_player_id();
begin
  if v_pid is null then
    raise exception 'Nessun profilo giocatore collegato' using errcode = '42501';
  end if;
  if p_document_version is null
     or p_document_version !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}(-v[0-9]{1,3})?$' then
    raise exception 'Versione del documento non valida' using errcode = '22023';
  end if;

  -- Revocare il consenso alla foto ne rimuove anche il riferimento
  update football.player_profiles
     set photo_consent_at = case when p_grant then now() else null end,
         photo_path = case when p_grant then photo_path else null end,
         updated_at = now()
   where player_id = v_pid;

  insert into football.consent_log (user_id, kind, action, document_version)
  values (v_uid, 'photo', case when p_grant then 'grant' else 'revoke' end, p_document_version);

  perform security.log_event('player.photo_consent', 'player', v_pid::text,
    jsonb_build_object('granted', p_grant));
end;
$$;

-- -------------------------------------------------------------
-- 4. Rosa pubblica: solo giocatori approvati, collegati, pubblicati, con account attivo
-- -------------------------------------------------------------
create or replace function football.public_roster()
returns table (
  player_id uuid, display_name text, shirt_number smallint, role text, bio text,
  photo_path text, secondary_role text, height_cm smallint, preferred_foot text, traits text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return query
  select p.id,
         coalesce(pp.sports_name, p.display_name),
         p.shirt_number,
         p.role,
         pp.bio,
         case when pp.photo_consent_at is not null then pp.photo_path end,
         pp.secondary_role,
         pp.height_cm,
         pp.preferred_foot,
         pp.traits
  from football.players p
  join football.player_profiles pp on pp.player_id = p.id and pp.is_published
  join core.profiles pr on pr.id = p.user_id and pr.account_status = 'active'
  where p.is_active and p.user_id is not null
  order by p.shirt_number nulls last, coalesce(pp.sports_name, p.display_name);
end;
$$;

-- Etichetta pubblica di un giocatore: nome solo se pubblicato, altrimenti solo il numero
create or replace function football.public_label(p_player uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select coalesce(pp.sports_name, p.display_name)
       from football.players p
       join football.player_profiles pp on pp.player_id = p.id and pp.is_published
      where p.id = p_player and p.user_id is not null),
    'Giocatore' || coalesce(
      (select ' #' || p.shirt_number::text from football.players p where p.id = p_player), '')
  );
$$;

-- Cronologia, MVP e formazione usano l'etichetta pubblica (nessun nome non pubblicato)
create or replace function public.match_timeline(p_match uuid)
returns table (minute smallint, kind text, player_name text)
language sql
stable
security invoker
set search_path = ''
as $$
  select e.minute, e.kind,
         case when e.player_id is null then null else football.public_label(e.player_id) end
  from football.match_events e
  where e.match_id = p_match
  order by e.minute nulls last, e.created_at;
$$;

create or replace function community.mvp_results(p_match uuid)
returns table (player_id uuid, player_name text, votes bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select v.player_id, football.public_label(v.player_id), count(*)::bigint
  from community.mvp_votes v
  join football.matches m on m.id = v.match_id and m.status = 'finished'
  where v.match_id = p_match
  group by v.player_id
  order by count(*) desc;
$$;

create or replace function public.match_lineup(p_match uuid)
returns table (player_id uuid, display_name text, shirt_number smallint)
language sql
stable
security invoker
set search_path = ''
as $$
  select l.player_id, football.public_label(l.player_id), p.shirt_number
  from football.lineups l
  join football.players p on p.id = l.player_id
  where l.match_id = p_match
  order by p.shirt_number nulls last;
$$;

-- -------------------------------------------------------------
-- 5. Staff: rosa completa con indicazione del collegamento (nessun dato dell'account)
-- -------------------------------------------------------------
drop function if exists public.roster_all();
drop function if exists football.roster_all();

create or replace function football.roster_all()
returns table (
  player_id uuid, display_name text, shirt_number smallint,
  role text, bio text, is_active boolean, is_linked boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not core.is_staff() then
    raise exception 'Operazione riservata allo staff' using errcode = '42501';
  end if;
  return query
  select p.id, p.display_name, p.shirt_number, p.role, p.bio, p.is_active,
         (p.user_id is not null)
  from football.players p
  order by p.is_active desc, p.shirt_number nulls last, p.display_name;
end;
$$;

-- -------------------------------------------------------------
-- 6. Approvazione e rifiuto (solo admin con MFA). Mai auto-approvazione.
-- -------------------------------------------------------------
create or replace function football.list_player_claims(p_status text)
returns table (
  claim_id uuid, nickname text, class_label text, status text,
  requested_at timestamptz, player_id uuid, decision_note text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform core.require_admin_mfa();
  return query
  select c.id, pr.nickname,
         case when pr.class_year is null then null
              else pr.class_year::text || pr.class_section::text end,
         c.status::text, c.requested_at, c.player_id, c.decision_note
  from football.player_claims c
  join core.profiles pr on pr.id = c.user_id
  where c.status::text = coalesce(p_status, 'pending')
  order by c.requested_at;
end;
$$;

create or replace function football.approve_player_claim(p_claim uuid, p_player uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c football.player_claims;
begin
  perform core.require_admin_mfa();

  select * into c from football.player_claims where id = p_claim for update;
  if not found then
    raise exception 'Richiesta inesistente' using errcode = 'P0002';
  end if;
  if c.status <> 'pending' then
    raise exception 'La richiesta non è più in attesa' using errcode = '42501';
  end if;
  if c.user_id = (select auth.uid()) then
    raise exception 'Non puoi approvare una tua richiesta' using errcode = '42501';
  end if;
  if p_note is null or char_length(trim(p_note)) < 3 then
    raise exception 'Indica la motivazione della decisione' using errcode = '22023';
  end if;
  if not exists (
    select 1 from football.players where id = p_player and is_active and user_id is null
  ) then
    raise exception 'Giocatore non disponibile per il collegamento' using errcode = '22023';
  end if;
  if exists (select 1 from football.players where user_id = c.user_id) then
    raise exception 'L’utente è già collegato a un giocatore' using errcode = '23505';
  end if;

  update football.player_claims
     set status = 'approved', player_id = p_player, decided_at = now(),
         decided_by = (select auth.uid()), decision_note = trim(p_note)
   where id = p_claim;

  update football.players set user_id = c.user_id where id = p_player;

  -- Riconoscimento != pubblicazione: il profilo nasce NON pubblicato (D-022)
  insert into football.player_profiles (player_id) values (p_player)
  on conflict (player_id) do nothing;

  perform security.log_event('player.claim_approved', 'player_claim', p_claim::text,
    jsonb_build_object('player', p_player));
end;
$$;

create or replace function football.reject_player_claim(p_claim uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c football.player_claims;
begin
  perform core.require_admin_mfa();

  select * into c from football.player_claims where id = p_claim for update;
  if not found then
    raise exception 'Richiesta inesistente' using errcode = 'P0002';
  end if;
  if c.status <> 'pending' then
    raise exception 'La richiesta non è più in attesa' using errcode = '42501';
  end if;
  if c.user_id = (select auth.uid()) then
    raise exception 'Non puoi decidere una tua richiesta' using errcode = '42501';
  end if;
  if p_note is null or char_length(trim(p_note)) < 3 then
    raise exception 'Indica la motivazione della decisione' using errcode = '22023';
  end if;

  update football.player_claims
     set status = 'rejected', decided_at = now(),
         decided_by = (select auth.uid()), decision_note = trim(p_note)
   where id = p_claim;

  perform security.log_event('player.claim_rejected', 'player_claim', p_claim::text, '{}'::jsonb);
end;
$$;

-- -------------------------------------------------------------
-- 7. Wrapper pubblici
-- -------------------------------------------------------------
create or replace function public.set_player_intent(p_intent text)
returns text language sql security invoker set search_path = ''
as $$ select core.set_player_intent(p_intent); $$;

create or replace function public.my_player_state()
returns table (intent text, claim_status text, linked boolean, claim_note text)
language sql stable security invoker set search_path = ''
as $$ select * from core.my_player_state(); $$;

create or replace function public.withdraw_my_participation()
returns void language sql security invoker set search_path = ''
as $$ select football.withdraw_my_participation(); $$;

create or replace function public.get_my_player_profile()
returns table (player_id uuid, display_name text, shirt_number smallint, role text,
  sports_name text, secondary_role text, height_cm smallint, preferred_foot text,
  traits text, bio text, is_published boolean, published_at timestamptz, photo_consent boolean)
language sql stable security invoker set search_path = ''
as $$ select * from football.get_my_player_profile(); $$;

create or replace function public.save_my_player_profile(
  p_sports_name text, p_secondary_role text, p_height_cm integer,
  p_preferred_foot text, p_traits text, p_bio text
)
returns void language sql security invoker set search_path = ''
as $$ select football.save_my_player_profile(p_sports_name, p_secondary_role, p_height_cm,
  p_preferred_foot, p_traits, p_bio); $$;

create or replace function public.set_my_publication(p_publish boolean, p_confirmed boolean, p_document_version text)
returns void language sql security invoker set search_path = ''
as $$ select football.set_my_publication(p_publish, p_confirmed, p_document_version); $$;

create or replace function public.set_my_photo_consent(p_grant boolean, p_document_version text)
returns void language sql security invoker set search_path = ''
as $$ select football.set_my_photo_consent(p_grant, p_document_version); $$;

drop function if exists public.roster();
create or replace function public.roster()
returns table (player_id uuid, display_name text, shirt_number smallint, role text, bio text,
  photo_path text, secondary_role text, height_cm smallint, preferred_foot text, traits text)
language sql stable security invoker set search_path = ''
as $$ select * from football.public_roster(); $$;

create or replace function public.roster_all()
returns table (player_id uuid, display_name text, shirt_number smallint, role text,
  bio text, is_active boolean, is_linked boolean)
language sql security invoker set search_path = ''
as $$ select * from football.roster_all(); $$;

create or replace function public.admin_list_player_claims(p_status text)
returns table (claim_id uuid, nickname text, class_label text, status text,
  requested_at timestamptz, player_id uuid, decision_note text)
language sql security invoker set search_path = ''
as $$ select * from football.list_player_claims(p_status); $$;

create or replace function public.admin_approve_player_claim(p_claim uuid, p_player uuid, p_note text)
returns void language sql security invoker set search_path = ''
as $$ select football.approve_player_claim(p_claim, p_player, p_note); $$;

create or replace function public.admin_reject_player_claim(p_claim uuid, p_note text)
returns void language sql security invoker set search_path = ''
as $$ select football.reject_player_claim(p_claim, p_note); $$;

-- -------------------------------------------------------------
-- 8. Grant
-- -------------------------------------------------------------
grant usage on schema football to authenticated;

revoke all on function core.set_player_intent(text) from public, anon;
grant execute on function core.set_player_intent(text) to authenticated;
revoke all on function core.my_player_state() from public, anon;
grant execute on function core.my_player_state() to authenticated;
revoke all on function football.my_player_id() from public, anon;
grant execute on function football.my_player_id() to authenticated;
revoke all on function football.withdraw_my_participation() from public, anon;
grant execute on function football.withdraw_my_participation() to authenticated;
revoke all on function football.get_my_player_profile() from public, anon;
grant execute on function football.get_my_player_profile() to authenticated;
revoke all on function football.save_my_player_profile(text, text, integer, text, text, text) from public, anon;
grant execute on function football.save_my_player_profile(text, text, integer, text, text, text) to authenticated;
revoke all on function football.set_my_publication(boolean, boolean, text) from public, anon;
grant execute on function football.set_my_publication(boolean, boolean, text) to authenticated;
revoke all on function football.set_my_photo_consent(boolean, text) from public, anon;
grant execute on function football.set_my_photo_consent(boolean, text) to authenticated;
revoke all on function football.public_roster() from public;
grant execute on function football.public_roster() to anon, authenticated;
-- Etichetta pubblica: non rivela nulla oltre a ciò che è già pubblico, ed è chiamata
-- dai wrapper invoker (match_timeline, match_lineup) con i permessi del visitatore.
revoke all on function football.public_label(uuid) from public;
grant execute on function football.public_label(uuid) to anon, authenticated;
revoke all on function football.roster_all() from public, anon;
grant execute on function football.roster_all() to authenticated;
revoke all on function football.list_player_claims(text) from public, anon;
grant execute on function football.list_player_claims(text) to authenticated;
revoke all on function football.approve_player_claim(uuid, uuid, text) from public, anon;
grant execute on function football.approve_player_claim(uuid, uuid, text) to authenticated;
revoke all on function football.reject_player_claim(uuid, text) from public, anon;
grant execute on function football.reject_player_claim(uuid, text) to authenticated;

revoke all on function public.set_player_intent(text) from public, anon;
grant execute on function public.set_player_intent(text) to authenticated;
revoke all on function public.my_player_state() from public, anon;
grant execute on function public.my_player_state() to authenticated;
revoke all on function public.withdraw_my_participation() from public, anon;
grant execute on function public.withdraw_my_participation() to authenticated;
revoke all on function public.get_my_player_profile() from public, anon;
grant execute on function public.get_my_player_profile() to authenticated;
revoke all on function public.save_my_player_profile(text, text, integer, text, text, text) from public, anon;
grant execute on function public.save_my_player_profile(text, text, integer, text, text, text) to authenticated;
revoke all on function public.set_my_publication(boolean, boolean, text) from public, anon;
grant execute on function public.set_my_publication(boolean, boolean, text) to authenticated;
revoke all on function public.set_my_photo_consent(boolean, text) from public, anon;
grant execute on function public.set_my_photo_consent(boolean, text) to authenticated;
revoke all on function public.roster() from public;
grant execute on function public.roster() to anon, authenticated;
revoke all on function public.roster_all() from public, anon;
grant execute on function public.roster_all() to authenticated;
revoke all on function public.admin_list_player_claims(text) from public, anon;
grant execute on function public.admin_list_player_claims(text) to authenticated;
revoke all on function public.admin_approve_player_claim(uuid, uuid, text) from public, anon;
grant execute on function public.admin_approve_player_claim(uuid, uuid, text) to authenticated;
revoke all on function public.admin_reject_player_claim(uuid, text) from public, anon;
grant execute on function public.admin_reject_player_claim(uuid, text) to authenticated;
