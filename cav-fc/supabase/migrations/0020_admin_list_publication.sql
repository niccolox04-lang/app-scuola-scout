-- 0020 · STATO: APPLICATA su hrgxlpeejmeritpznowv (cavfc_0020_admin_list_publication)
create or replace function football.admin_list_publication()
returns table (player_id uuid, display_name text, shirt_number smallint, is_linked boolean,
               publication_allowed boolean, is_published boolean)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform core.require_admin_mfa();
  return query
  select p.id, p.display_name, p.shirt_number, (p.user_id is not null),
         p.publication_allowed, coalesce(pp.is_published, false)
  from football.players p
  left join football.player_profiles pp on pp.player_id = p.id
  where p.is_active
  order by p.shirt_number nulls last, p.display_name;
end;
$$;

create or replace function public.admin_list_publication()
returns table (player_id uuid, display_name text, shirt_number smallint, is_linked boolean,
               publication_allowed boolean, is_published boolean)
language sql stable set search_path = ''
as $$ select * from football.admin_list_publication(); $$;

revoke execute on function football.admin_list_publication() from public, anon;
revoke execute on function public.admin_list_publication() from public, anon;
grant execute on function football.admin_list_publication() to authenticated;
grant execute on function public.admin_list_publication() to authenticated;
