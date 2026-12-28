-- =============================================================
-- CAV-FC · Migrazione 0010 · Squadra, dettaglio partita, archivio, MVP
-- Stato: SCRITTA, NON ESEGUITA.
-- =============================================================

-- -------------------------------------------------------------
-- Gestione partita e rosa (solo staff). Ogni operazione è verificata nel database.
-- -------------------------------------------------------------
create or replace function football.set_match_result(
  p_match uuid, p_status football.match_status, p_home smallint, p_away smallint
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  m football.matches;
begin
  if not core.is_staff() then
    raise exception 'Operazione riservata allo staff' using errcode = '42501';
  end if;

  select * into m from football.matches where id = p_match for update;
  if not found then
    raise exception 'Partita inesistente' using errcode = 'P0002';
  end if;
  if m.status = 'cancelled' then
    raise exception 'La partita è annullata' using errcode = '42501';
  end if;
  if (p_home is null) <> (p_away is null) then
    raise exception 'Inserisci entrambi i punteggi' using errcode = '22023';
  end if;
  if p_status in ('live', 'half_time', 'finished') and p_home is null then
    raise exception 'Il risultato è obbligatorio per partite iniziate' using errcode = '22023';
  end if;
  if p_status in ('scheduled', 'predictions_open', 'postponed', 'cancelled') and p_home is not null then
    raise exception 'Il risultato si inserisce solo per partite iniziate' using errcode = '22023';
  end if;

  update football.matches
     set status = p_status, home_score = p_home, away_score = p_away
   where id = p_match;
end;
$$;

create or replace function football.add_match_event(
  p_match uuid, p_minute smallint, p_kind text, p_player uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not core.is_staff() then
    raise exception 'Operazione riservata allo staff' using errcode = '42501';
  end if;
  if not exists (select 1 from football.matches where id = p_match and status <> 'cancelled') then
    raise exception 'Partita non disponibile' using errcode = 'P0002';
  end if;
  if p_player is not null and not exists (
    select 1 from football.players where id = p_player and is_active
  ) then
    raise exception 'Giocatore non valido' using errcode = '22023';
  end if;

  insert into football.match_events (match_id, player_id, minute, kind)
  values (p_match, p_player, p_minute, p_kind)
  returning id into v_id;

  return v_id;
end;
$$;

create or replace function football.create_player(
  p_name text, p_number smallint, p_role text, p_bio text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not core.is_staff() then
    raise exception 'Operazione riservata allo staff' using errcode = '42501';
  end if;
  if p_role is not null and p_role not in ('GK', 'DEF', 'MID', 'FWD') then
    raise exception 'Ruolo non valido' using errcode = '22023';
  end if;

  insert into football.players (display_name, shirt_number, role, bio, is_active)
  values (trim(p_name), p_number, p_role, nullif(trim(p_bio), ''), true)
  returning id into v_id;

  return v_id;
end;
$$;

-- -------------------------------------------------------------
-- MVP: finestra di voto di sette giorni dal calcio d'inizio.
-- Ridefinisce la funzione della migrazione 0005.
-- -------------------------------------------------------------
create or replace function community.cast_mvp_vote(p_match uuid, p_player uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  m football.matches;
begin
  if not core.has_class((select auth.uid())) then
    raise exception 'Completa il profilo con la classe per partecipare' using errcode = '42501';
  end if;

  select * into m from football.matches where id = p_match;
  if not found or m.status <> 'finished' or now() > m.kickoff_at + interval '7 days' then
    raise exception 'Votazione non disponibile per questa partita' using errcode = '42501';
  end if;
  if not exists (select 1 from football.players where id = p_player and is_active) then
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

-- Risultati MVP: solo conteggi aggregati, nessun voto individuale.
-- Visibili solo a partita terminata.
create or replace function community.mvp_results(p_match uuid)
returns table (player_id uuid, player_name text, votes bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select v.player_id, p.display_name, count(*)::bigint
  from community.mvp_votes v
  join football.matches m on m.id = v.match_id and m.status = 'finished'
  join football.players p on p.id = v.player_id
  where v.match_id = p_match
  group by v.player_id, p.display_name
  order by count(*) desc, p.display_name;
$$;

-- -------------------------------------------------------------
-- Wrapper pubblici
-- -------------------------------------------------------------
create or replace function public.roster()
returns table (player_id uuid, display_name text, shirt_number smallint, role text, bio text, photo_path text)
language sql
stable
security invoker
set search_path = ''
as $$
  select p.id, p.display_name, p.shirt_number, p.role, p.bio, p.photo_path
  from football.players p
  where p.is_active
  order by p.shirt_number nulls last, p.display_name;
$$;

create or replace function public.finished_matches(p_limit integer default 20)
returns table (
  id uuid, competition text, kickoff_at timestamptz, predictions_close_at timestamptz,
  venue text, status football.match_status, home_name text, away_name text,
  home_score smallint, away_score smallint, is_derby boolean, is_cavour_home boolean
)
language sql
stable
security invoker
set search_path = ''
as $$
  select m.id, m.competition, m.kickoff_at, m.predictions_close_at, m.venue, m.status,
         th.name, ta.name, m.home_score, m.away_score, m.is_derby, th.is_cavour
  from football.matches m
  join football.teams th on th.id = m.home_team_id
  join football.teams ta on ta.id = m.away_team_id
  where m.status = 'finished'
  order by m.kickoff_at desc
  limit least(greatest(p_limit, 1), 50);
$$;

create or replace function public.match_detail(p_match uuid)
returns table (
  id uuid, competition text, kickoff_at timestamptz, predictions_close_at timestamptz,
  venue text, status football.match_status, home_name text, away_name text,
  home_score smallint, away_score smallint, is_derby boolean, is_cavour_home boolean
)
language sql
stable
security invoker
set search_path = ''
as $$
  select m.id, m.competition, m.kickoff_at, m.predictions_close_at, m.venue, m.status,
         th.name, ta.name, m.home_score, m.away_score, m.is_derby, th.is_cavour
  from football.matches m
  join football.teams th on th.id = m.home_team_id
  join football.teams ta on ta.id = m.away_team_id
  where m.id = p_match and m.status <> 'cancelled';
$$;

create or replace function public.match_timeline(p_match uuid)
returns table (minute smallint, kind text, player_name text)
language sql
stable
security invoker
set search_path = ''
as $$
  select e.minute, e.kind, p.display_name
  from football.match_events e
  left join football.players p on p.id = e.player_id
  where e.match_id = p_match
  order by e.minute nulls last, e.created_at;
$$;

create or replace function public.mvp_results(p_match uuid)
returns table (player_id uuid, player_name text, votes bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select * from community.mvp_results(p_match);
$$;

create or replace function public.my_mvp_vote(p_match uuid)
returns uuid
language sql
stable
security invoker
set search_path = ''
as $$
  select v.player_id
  from community.mvp_votes v
  where v.match_id = p_match and v.user_id = (select auth.uid());
$$;

create or replace function public.set_match_result(
  p_match uuid, p_status football.match_status, p_home smallint, p_away smallint
)
returns void
language sql
security invoker
set search_path = ''
as $$
  select football.set_match_result(p_match, p_status, p_home, p_away);
$$;

create or replace function public.add_match_event(
  p_match uuid, p_minute smallint, p_kind text, p_player uuid
)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select football.add_match_event(p_match, p_minute, p_kind, p_player);
$$;

create or replace function public.create_player(
  p_name text, p_number smallint, p_role text, p_bio text
)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select football.create_player(p_name, p_number, p_role, p_bio);
$$;

-- -------------------------------------------------------------
-- Grant
-- -------------------------------------------------------------
grant usage on schema community to anon, authenticated;

revoke all on function football.set_match_result(uuid, football.match_status, smallint, smallint) from public, anon;
grant execute on function football.set_match_result(uuid, football.match_status, smallint, smallint) to authenticated;
revoke all on function football.add_match_event(uuid, smallint, text, uuid) from public, anon;
grant execute on function football.add_match_event(uuid, smallint, text, uuid) to authenticated;
revoke all on function football.create_player(text, smallint, text, text) from public, anon;
grant execute on function football.create_player(text, smallint, text, text) to authenticated;
revoke all on function community.mvp_results(uuid) from public;
grant execute on function community.mvp_results(uuid) to anon, authenticated;

grant execute on function public.roster() to anon, authenticated;
grant execute on function public.finished_matches(integer) to anon, authenticated;
grant execute on function public.match_detail(uuid) to anon, authenticated;
grant execute on function public.match_timeline(uuid) to anon, authenticated;
grant execute on function public.mvp_results(uuid) to anon, authenticated;
revoke all on function public.my_mvp_vote(uuid) from public, anon;
grant execute on function public.my_mvp_vote(uuid) to authenticated;
revoke all on function public.set_match_result(uuid, football.match_status, smallint, smallint) from public, anon;
grant execute on function public.set_match_result(uuid, football.match_status, smallint, smallint) to authenticated;
revoke all on function public.add_match_event(uuid, smallint, text, uuid) from public, anon;
grant execute on function public.add_match_event(uuid, smallint, text, uuid) to authenticated;
revoke all on function public.create_player(text, smallint, text, text) from public, anon;
grant execute on function public.create_player(text, smallint, text, text) to authenticated;
