-- =============================================================
-- CAV-FC · Migrazione 0005 · Sondaggi, MVP, segnalazioni
-- Stato: SCRITTA, NON ESEGUITA.
-- =============================================================

create schema if not exists community;

-- Sondaggi (sezione 12)
create table community.polls (
  id          uuid primary key default gen_random_uuid(),
  question    text not null check (char_length(question) between 5 and 200),
  opens_at    timestamptz not null default now(),
  closes_at   timestamptz not null,
  created_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  constraint poll_window check (closes_at > opens_at)
);

create table community.poll_options (
  id       uuid primary key default gen_random_uuid(),
  poll_id  uuid not null references community.polls (id) on delete cascade,
  label    text not null check (char_length(label) between 1 and 80),
  position smallint not null check (position between 1 and 20),
  unique (poll_id, position)
);

-- Un voto per utente e sondaggio
create table community.poll_votes (
  poll_id   uuid not null references community.polls (id) on delete cascade,
  user_id   uuid not null references auth.users (id) on delete cascade,
  option_id uuid not null references community.poll_options (id) on delete cascade,
  voted_at  timestamptz not null default now(),
  primary key (poll_id, user_id)
);

-- MVP partita (sezione 8.7): un voto per utente e partita
create table community.mvp_votes (
  match_id   uuid not null references football.matches (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  player_id  uuid not null references football.players (id) on delete cascade,
  voted_at   timestamptz not null default now(),
  primary key (match_id, user_id)
);

-- Segnalazioni (sezione 12, moderazione)
create type community.report_status as enum ('open', 'reviewed', 'dismissed', 'actioned');

create table community.reports (
  id           uuid primary key default gen_random_uuid(),
  reporter_id  uuid not null references auth.users (id) on delete cascade,
  target_type  text not null check (target_type in ('profile', 'player_photo', 'poll', 'other')),
  target_id    text not null check (char_length(target_id) between 1 and 80),
  reason       text not null check (char_length(reason) between 3 and 500),
  status       community.report_status not null default 'open',
  created_at   timestamptz not null default now(),
  handled_by   uuid references auth.users (id) on delete set null,
  handled_at   timestamptz
);

-- -------------------------------------------------------------
-- Funzioni di voto
-- -------------------------------------------------------------
create or replace function community.cast_poll_vote(p_poll uuid, p_option uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_poll community.polls;
begin
  if not core.has_class((select auth.uid())) then
    raise exception 'Completa il profilo con la classe per partecipare' using errcode = '42501';
  end if;

  select * into v_poll from community.polls where id = p_poll;
  if not found or now() < v_poll.opens_at or now() >= v_poll.closes_at then
    raise exception 'Sondaggio non disponibile' using errcode = '42501';
  end if;
  if not exists (select 1 from community.poll_options where id = p_option and poll_id = p_poll) then
    raise exception 'Opzione non valida' using errcode = '22023';
  end if;

  begin
    insert into community.poll_votes (poll_id, user_id, option_id)
    values (p_poll, (select auth.uid()), p_option);
  exception when unique_violation then
    raise exception 'Hai già votato questo sondaggio' using errcode = '23505';
  end;
end;
$$;

create or replace function community.cast_mvp_vote(p_match uuid, p_player uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not core.has_class((select auth.uid())) then
    raise exception 'Completa il profilo con la classe per partecipare' using errcode = '42501';
  end if;

  if not exists (
    select 1 from football.matches where id = p_match and status = 'finished'
  ) then
    raise exception 'Votazione non disponibile per questa partita' using errcode = '42501';
  end if;
  if not exists (
    select 1 from football.players where id = p_player and is_active
  ) then
    raise exception 'Giocatore non valido' using errcode = '22023';
  end if;

  begin
    insert into community.mvp_votes (match_id, user_id, player_id)
    values (p_match, (select auth.uid()), p_player);
  exception when unique_violation then
    raise exception 'Hai già votato per questa partita' using errcode = '23505';
  end;
end;
$$;

-- -------------------------------------------------------------
-- RLS
-- -------------------------------------------------------------
alter table community.polls        enable row level security;
alter table community.poll_options enable row level security;
alter table community.poll_votes   enable row level security;
alter table community.mvp_votes    enable row level security;
alter table community.reports      enable row level security;

create policy polls_read on community.polls
  for select to anon, authenticated using (true);
create policy polls_staff_write on community.polls
  for all to authenticated
  using ((select core.is_staff())) with check ((select core.is_staff()));

create policy poll_options_read on community.poll_options
  for select to anon, authenticated using (true);
create policy poll_options_staff_write on community.poll_options
  for all to authenticated
  using ((select core.is_staff())) with check ((select core.is_staff()));

-- Voti: nessuna lettura individuale dal client; aggregati tramite funzioni future
create policy poll_votes_read_own on community.poll_votes
  for select to authenticated using ((select auth.uid()) = user_id);

create policy mvp_votes_read_own on community.mvp_votes
  for select to authenticated using ((select auth.uid()) = user_id);

create policy reports_insert_own on community.reports
  for insert to authenticated with check ((select auth.uid()) = reporter_id);
create policy reports_read_own on community.reports
  for select to authenticated using ((select auth.uid()) = reporter_id);
create policy reports_staff_all on community.reports
  for all to authenticated
  using ((select core.is_staff())) with check ((select core.is_staff()));

grant select on community.polls, community.poll_options to anon, authenticated;
grant insert, update, delete on community.polls, community.poll_options to authenticated;
grant select on community.poll_votes, community.mvp_votes to authenticated;
grant select, insert on community.reports to authenticated;
grant update, delete on community.reports to authenticated;

revoke all on function community.cast_poll_vote(uuid, uuid) from public, anon;
grant execute on function community.cast_poll_vote(uuid, uuid) to authenticated;
revoke all on function community.cast_mvp_vote(uuid, uuid) from public, anon;
grant execute on function community.cast_mvp_vote(uuid, uuid) to authenticated;
