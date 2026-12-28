-- =============================================================
-- CAV-FC · Migrazione 0003 · Squadre, partite, giocatori, presenze
-- Stato: SCRITTA, NON ESEGUITA.
-- Dati pubblici letti da anon; scritture solo da staff.
-- =============================================================

create schema if not exists football;

create type football.match_status as enum (
  'scheduled', 'predictions_open', 'live', 'half_time',
  'finished', 'postponed', 'cancelled'
);

create table football.teams (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 2 and 80),
  short_name  text check (char_length(short_name) between 2 and 12),
  is_cavour   boolean not null default false,
  crest_path  text,
  created_at  timestamptz not null default now()
);

-- Esiste una sola squadra "Cavour"
create unique index teams_single_cavour on football.teams (is_cavour) where is_cavour;

create table football.matches (
  id                      uuid primary key default gen_random_uuid(),
  home_team_id            uuid not null references football.teams (id),
  away_team_id            uuid not null references football.teams (id),
  competition             text not null check (char_length(competition) between 2 and 80),
  kickoff_at              timestamptz not null,
  predictions_close_at    timestamptz not null,
  venue                   text check (char_length(venue) <= 120),
  status                  football.match_status not null default 'scheduled',
  home_score              smallint check (home_score between 0 and 99),
  away_score              smallint check (away_score between 0 and 99),
  is_derby                boolean not null default false,
  created_by              uuid references auth.users (id) on delete set null,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  constraint teams_differ check (home_team_id <> away_team_id),
  constraint closes_before_kickoff check (predictions_close_at <= kickoff_at),
  -- Il punteggio è presente solo quando la partita è iniziata o terminata
  constraint score_pair check (
    (home_score is null and away_score is null)
    or (home_score is not null and away_score is not null)
  )
);

create index matches_kickoff_idx on football.matches (kickoff_at);

create table football.players (
  id           uuid primary key default gen_random_uuid(),
  display_name text not null check (char_length(display_name) between 2 and 40),
  shirt_number smallint check (shirt_number between 1 and 99),
  role         text check (role in ('GK', 'DEF', 'MID', 'FWD')),
  bio          text check (char_length(bio) <= 400),
  photo_path   text,
  -- Consenso per la pubblicazione della foto, obbligatorio se photo_path è valorizzato
  photo_consent_at timestamptz,
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  constraint photo_requires_consent check (photo_path is null or photo_consent_at is not null)
);

create table football.match_events (
  id          uuid primary key default gen_random_uuid(),
  match_id    uuid not null references football.matches (id) on delete cascade,
  player_id   uuid references football.players (id) on delete set null,
  minute      smallint check (minute between 0 and 130),
  kind        text not null check (kind in ('goal', 'own_goal', 'yellow', 'red', 'substitution')),
  created_at  timestamptz not null default now()
);

create index match_events_match_idx on football.match_events (match_id, minute);

-- Token di check-in: solo hash, mai il valore in chiaro (sezione 8.2, 15.9)
create table football.checkin_tokens (
  id           uuid primary key default gen_random_uuid(),
  match_id     uuid not null references football.matches (id) on delete cascade,
  token_hash   text not null unique,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null,
  consumed_at  timestamptz,
  created_by   uuid references auth.users (id) on delete set null,
  constraint expiry_after_creation check (expires_at > created_at)
);

-- Presenza verificata: una per utente e partita
create table football.match_attendance (
  match_id     uuid not null references football.matches (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  token_id     uuid references football.checkin_tokens (id) on delete set null,
  method       text not null check (method in ('qr', 'code', 'organizer')),
  verified_at  timestamptz not null default now(),
  voided_at    timestamptz,
  voided_by    uuid references auth.users (id) on delete set null,
  void_reason  text check (char_length(void_reason) <= 300),
  primary key (match_id, user_id),
  constraint void_consistency check (
    (voided_at is null and voided_by is null)
    or (voided_at is not null and voided_by is not null and void_reason is not null)
  )
);

-- -------------------------------------------------------------
-- Audit delle variazioni di partita (risultato, stato, orario)
-- -------------------------------------------------------------
create or replace function football.audit_match_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (new.status, new.home_score, new.away_score, new.kickoff_at)
     is distinct from (old.status, old.home_score, old.away_score, old.kickoff_at) then
    perform security.log_event(
      'match.updated', 'match', new.id::text,
      jsonb_build_object(
        'status_from', old.status, 'status_to', new.status,
        'score_from', coalesce(old.home_score::text, '-') || '-' || coalesce(old.away_score::text, '-'),
        'score_to',   coalesce(new.home_score::text, '-') || '-' || coalesce(new.away_score::text, '-')
      )
    );
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create trigger matches_audit
  before update on football.matches
  for each row execute function football.audit_match_change();

-- -------------------------------------------------------------
-- RLS
-- -------------------------------------------------------------
alter table football.teams           enable row level security;
alter table football.matches         enable row level security;
alter table football.players         enable row level security;
alter table football.match_events    enable row level security;
alter table football.checkin_tokens  enable row level security;
alter table football.match_attendance enable row level security;

-- Lettura pubblica di squadre, partite, giocatori attivi ed eventi
create policy teams_read on football.teams
  for select to anon, authenticated using (true);
create policy teams_staff_write on football.teams
  for all to authenticated
  using ((select core.is_staff())) with check ((select core.is_staff()));

create policy matches_read on football.matches
  for select to anon, authenticated using (true);
create policy matches_staff_write on football.matches
  for all to authenticated
  using ((select core.is_staff())) with check ((select core.is_staff()));

create policy players_read_active on football.players
  for select to anon, authenticated using (is_active);
create policy players_staff_all on football.players
  for all to authenticated
  using ((select core.is_staff())) with check ((select core.is_staff()));

create policy events_read on football.match_events
  for select to anon, authenticated using (true);
create policy events_staff_write on football.match_events
  for all to authenticated
  using ((select core.is_staff())) with check ((select core.is_staff()));

-- Token: nessun accesso diretto dai client
-- (nessuna policy, nessun grant: solo funzioni definer e service role)

-- Presenze: ciascuno vede le proprie, lo staff vede tutte. Nessuna scrittura diretta.
create policy attendance_read_own on football.match_attendance
  for select to authenticated using ((select auth.uid()) = user_id);
create policy attendance_read_staff on football.match_attendance
  for select to authenticated using ((select core.is_staff()));

-- Grant espliciti (il default è deny)
grant select on football.teams, football.matches, football.players, football.match_events
  to anon, authenticated;
grant insert, update, delete on football.teams, football.matches, football.players, football.match_events
  to authenticated;
grant select on football.match_attendance to authenticated;
revoke all on football.checkin_tokens from anon, authenticated;
