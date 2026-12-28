-- 0016 · STATO: APPLICATA su hrgxlpeejmeritpznowv (cavfc_0016_public_surface_fixes)
create or replace function football.public_label(p_player uuid)
returns text
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select coalesce(pp.sports_name, p.display_name)
       from football.players p
       join football.player_profiles pp on pp.player_id = p.id and pp.is_published
       join core.profiles pr on pr.id = p.user_id and pr.account_status = 'active'
      where p.id = p_player and p.user_id is not null and p.is_active and p.publication_allowed),
    'Giocatore' || coalesce(
      (select ' #' || p.shirt_number::text from football.players p where p.id = p_player), '')
  );
$$;

alter function public.match_timeline(uuid) security definer;
alter function public.match_timeline(uuid) set search_path = '';

drop policy if exists lineups_read on football.lineups;
drop policy if exists events_read on football.match_events;
create policy lineups_staff_read on football.lineups
  for select to authenticated using ((select core.is_staff()));
revoke select on football.lineups, football.match_events from anon;

alter function public.leaderboard(integer) security definer;
alter function public.leaderboard(integer) set search_path = '';

alter default privileges for role postgres revoke execute on functions from public;
