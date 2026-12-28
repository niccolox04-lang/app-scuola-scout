-- =============================================================
-- CAV-FC · Migrazione 0033 · Fanta-Cav: giornata, classe contro classe, andamento; premi stagionali
-- Solo letture calcolate da dati già registrati. Nomi sempre tramite le regole di pubblicazione;
-- le squadre nascoste dallo staff non compaiono; le classi compaiono solo con almeno 2 squadre.
-- =============================================================

create or replace function fantasy.insights()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  s fantasy.seasons;
  v_match uuid;
begin
  if v_uid is null or not exists (select 1 from core.profiles where id = v_uid and account_status = 'active') then
    raise exception 'Accesso richiesto' using errcode = '42501';
  end if;
  select * into s from fantasy.seasons where is_active;
  if not found then
    return jsonb_build_object('round', null, 'classes', '[]'::jsonb, 'trend', '[]'::jsonb, 'records', '[]'::jsonb);
  end if;
  select va.match_id into v_match from fantasy.validations va join football.matches m on m.id = va.match_id
    where va.season_id = s.id order by m.kickoff_at desc limit 1;

  return jsonb_build_object(
    'round', case when v_match is null then null else jsonb_build_object(
      'match_id', v_match, 'label', community.match_label(v_match),
      'top_players', (select coalesce(jsonb_agg(jsonb_build_object(
          'name', football.public_label(x.player_id), 'role', x.role, 'points', x.points) order by x.points desc, x.player_id), '[]'::jsonb)
        from (select ps.player_id, p.role, ps.points from fantasy.player_scores ps join football.players p on p.id = ps.player_id
              where ps.season_id = s.id and ps.match_id = v_match and ps.played and fantasy.eligible(ps.player_id)
              order by ps.points desc, ps.player_id limit 5) x),
      'top_teams', (select coalesce(jsonb_agg(jsonb_build_object('name', x.name, 'nickname', x.nickname, 'points', x.points, 'mine', x.mine)
          order by x.points desc, x.name), '[]'::jsonb)
        from (select t.name, pr.nickname, ts.points, t.user_id = v_uid as mine
              from fantasy.team_scores ts join fantasy.teams t on t.id = ts.team_id
              join core.profiles pr on pr.id = t.user_id and pr.account_status = 'active'
              where ts.match_id = v_match and ts.season_id = s.id and (not t.hidden or t.user_id = v_uid)
              order by ts.points desc, t.name limit 3) x)) end,
    'classes', (select coalesce(jsonb_agg(row_to_json(c) order by c.avg_points desc, c.label), '[]'::jsonb) from (
        select pr.class_year::text || pr.class_section as label,
               count(*) as teams,
               round(avg(tot.points), 1) as avg_points,
               round(sum(tot.points), 1) as total_points
        from fantasy.teams t
        join core.profiles pr on pr.id = t.user_id and pr.account_status = 'active' and pr.class_year is not null
        join lateral (select coalesce(sum(ts.points), 0) as points from fantasy.team_scores ts where ts.team_id = t.id) tot on true
        where t.season_id = s.id and not t.hidden
        group by pr.class_year, pr.class_section
        having count(*) >= 2) c),
    'trend', (select coalesce(jsonb_agg(jsonb_build_object('label', r.label, 'points', r.points, 'total', r.total, 'rank', r.rank)
        order by r.kickoff_at), '[]'::jsonb) from (
        select m.kickoff_at, community.match_label(m.id) as label, ts.points,
               sum(ts.points) over (order by m.kickoff_at) as total,
               (select 1 + count(*) from (
                  select t2.id, sum(ts2.points) as tot
                  from fantasy.teams t2 join fantasy.team_scores ts2 on ts2.team_id = t2.id
                  join football.matches m2 on m2.id = ts2.match_id and m2.kickoff_at <= m.kickoff_at
                  where t2.season_id = s.id group by t2.id) z
                where z.tot > (select coalesce(sum(ts3.points), 0) from fantasy.team_scores ts3
                               join football.matches m3 on m3.id = ts3.match_id and m3.kickoff_at <= m.kickoff_at
                               where ts3.team_id = t.id)) as rank
        from fantasy.teams t
        join fantasy.team_scores ts on ts.team_id = t.id
        join football.matches m on m.id = ts.match_id
        where t.season_id = s.id and t.user_id = v_uid) r),
    'records', (select coalesce(jsonb_agg(jsonb_build_object('name', x.name, 'label', x.label, 'points', x.points) order by x.points desc), '[]'::jsonb)
        from (select football.public_label(ps.player_id) as name, community.match_label(ps.match_id) as label, ps.points
              from fantasy.player_scores ps where ps.season_id = s.id and ps.played and fantasy.eligible(ps.player_id)
              order by ps.points desc, ps.match_id limit 3) x)
  );
end;
$$;

-- Premi stagionali: solo da statistiche reali, giocatori solo se pubblicati.
create or replace function football.season_awards()
returns jsonb language sql stable security definer set search_path = ''
as $$
  with per as (
    select p.id,
      (select count(*) from football.match_events e join football.matches m on m.id = e.match_id and m.status = 'finished'
         where e.player_id = p.id and e.kind in ('goal','penalty_goal')) as goals,
      (select count(*) from football.match_events e join football.matches m on m.id = e.match_id and m.status = 'finished'
         where e.related_player_id = p.id and e.kind = 'goal') as assists,
      (select count(*) from community.mvp_votes v join football.matches m on m.id = v.match_id
         where v.player_id = p.id and m.status = 'finished' and now() > m.kickoff_at + interval '7 days') as mvp_votes,
      (select count(*) from football.matches m join football.teams h on h.id = m.home_team_id
         where m.status = 'finished' and p.id in (select football.played_players(m.id))
           and (case when h.is_cavour then m.away_score else m.home_score end) = 0
           and p.role = 'GK') as clean_sheets
    from football.players p
    join football.player_profiles pp on pp.player_id = p.id and pp.is_published
    join core.profiles pr on pr.id = p.user_id and pr.account_status = 'active'
    where p.is_active and p.publication_allowed
  ),
  pick as (
    select 'top_scorer' as key, id, goals as value from per where goals > 0 order by goals desc, id limit 1
  ), pick2 as (
    select 'top_assist', id, assists from per where assists > 0 order by assists desc, id limit 1
  ), pick3 as (
    select 'mvp', id, mvp_votes from per where mvp_votes > 0 order by mvp_votes desc, id limit 1
  ), pick4 as (
    select 'wall', id, clean_sheets from per where clean_sheets > 0 order by clean_sheets desc, id limit 1
  ), allp as (
    select * from pick union all select * from pick2 union all select * from pick3 union all select * from pick4
  )
  select case when (select auth.uid()) is null then null else
    coalesce((select jsonb_agg(jsonb_build_object('key', a.key, 'name', football.public_label(a.id), 'value', a.value)) from allp a), '[]'::jsonb) end;
$$;

create or replace function public.fantasy_insights() returns jsonb language sql stable set search_path = ''
as $$ select fantasy.insights(); $$;
create or replace function public.season_awards() returns jsonb language sql stable set search_path = ''
as $$ select football.season_awards(); $$;

do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig from pg_proc p
    where (p.pronamespace::regnamespace::text = 'fantasy' and p.proname = 'insights')
       or (p.pronamespace::regnamespace::text = 'football' and p.proname = 'season_awards')
       or (p.pronamespace::regnamespace::text = 'public' and p.proname in ('fantasy_insights','season_awards'))
  loop
    execute format('revoke execute on function %s from public, anon', r.sig);
    execute format('grant execute on function %s to authenticated', r.sig);
  end loop;
end $$;
