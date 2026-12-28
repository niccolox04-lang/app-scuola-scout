-- 0015 · Hardening privilegi. STATO: APPLICATA su hrgxlpeejmeritpznowv (cavfc_0015_privilege_hardening)
-- 1) public.match_lineup -> SECURITY DEFINER (espone solo id, etichetta pubblica, maglia)
alter function public.match_lineup(uuid) security definer;
alter function public.match_lineup(uuid) set search_path = '';

-- 2) public_label rispetta il gate di pubblicazione
create or replace function football.public_label(p_player uuid)
returns text
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select coalesce(pp.sports_name, p.display_name)
       from football.players p
       join football.player_profiles pp on pp.player_id = p.id and pp.is_published
      where p.id = p_player and p.user_id is not null and p.publication_allowed),
    'Giocatore' || coalesce(
      (select ' #' || p.shirt_number::text from football.players p where p.id = p_player), '')
  );
$$;

-- 3) football.players non leggibile da anon né da tutti gli autenticati
drop policy if exists players_read_active on football.players;
revoke select on football.players from anon;
create policy players_read_own on football.players
  for select to authenticated using (user_id = (select auth.uid()));

-- 4) RLS su game.point_rules
alter table game.point_rules enable row level security;

-- 5) EXECUTE: niente PUBLIC/anon sulle funzioni interne (whitelist di lettura pubblica)
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig, n.nspname, p.proname
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('core','football','game','community','security','public')
      and p.prokind = 'f'
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    execute format('revoke execute on function %s from public, anon', r.sig);
    execute format('grant execute on function %s to authenticated', r.sig);
    if (r.nspname, r.proname) in (
      ('game','leaderboard'),('community','mvp_results'),
      ('football','public_label'),('football','public_roster'),
      ('public','finished_matches'),('public','leaderboard'),('public','match_detail'),
      ('public','match_lineup'),('public','match_timeline'),('public','mvp_results'),
      ('public','roster'),('public','upcoming_matches')) then
      execute format('grant execute on function %s to anon', r.sig);
    end if;
  end loop;
end $$;

-- 6) Default privileges
alter default privileges for role postgres in schema core, football, game, community, security, public
  revoke execute on functions from public, anon;
