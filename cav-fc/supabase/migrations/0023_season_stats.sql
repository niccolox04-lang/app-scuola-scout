-- =============================================================
-- CAV-FC · Migrazione 0023 · Statistiche di stagione
-- Bilancio di squadra dalle partite terminate; statistiche individuali solo
-- per chi ha un profilo pubblicato e autorizzato (stesse condizioni della rosa),
-- così chi non è pubblicato non è tracciabile. Solo utenti autenticati.
-- =============================================================

create or replace function football.season_stats()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with games as (
    select m.id,
      case when h.is_cavour then m.home_score else m.away_score end as gf,
      case when h.is_cavour then m.away_score else m.home_score end as ga
    from football.matches m
    join football.teams h on h.id = m.home_team_id
    join football.teams a on a.id = m.away_team_id
    where m.status = 'finished' and m.home_score is not null and m.away_score is not null
      and (h.is_cavour or a.is_cavour)
  ),
  visible as (
    select p.id, coalesce(pp.sports_name, p.display_name) as name, p.shirt_number
    from football.players p
    join football.player_profiles pp on pp.player_id = p.id and pp.is_published
    join core.profiles pr on pr.id = p.user_id and pr.account_status = 'active'
    where p.is_active and p.publication_allowed
  ),
  per_player as (
    select v.id, v.name, v.shirt_number,
      (select count(*) from football.lineups l join games g on g.id = l.match_id where l.player_id = v.id) as appearances,
      (select count(*) from football.match_events e join games g on g.id = e.match_id where e.player_id = v.id and e.kind = 'goal') as goals,
      (select count(*) from football.match_events e join games g on g.id = e.match_id where e.player_id = v.id and e.kind = 'yellow') as yellow,
      (select count(*) from football.match_events e join games g on g.id = e.match_id where e.player_id = v.id and e.kind = 'red') as red
    from visible v
  )
  select case when (select auth.uid()) is null then null else jsonb_build_object(
    'team', (select jsonb_build_object(
        'played', count(*),
        'won', count(*) filter (where gf > ga),
        'drawn', count(*) filter (where gf = ga),
        'lost', count(*) filter (where gf < ga),
        'goals_for', coalesce(sum(gf), 0),
        'goals_against', coalesce(sum(ga), 0)) from games),
    'players', (select coalesce(jsonb_agg(jsonb_build_object(
        'player_id', id, 'name', name, 'shirt_number', shirt_number,
        'appearances', appearances, 'goals', goals, 'yellow', yellow, 'red', red)
        order by goals desc, appearances desc, name), '[]'::jsonb)
      from per_player where appearances + goals + yellow + red > 0)
  ) end;
$$;

create or replace function public.season_stats()
returns jsonb language sql stable set search_path = ''
as $$ select football.season_stats(); $$;

grant usage on schema football to authenticated;
revoke all on function football.season_stats() from public, anon;
revoke all on function public.season_stats() from public, anon;
grant execute on function football.season_stats() to authenticated;
grant execute on function public.season_stats() to authenticated;
