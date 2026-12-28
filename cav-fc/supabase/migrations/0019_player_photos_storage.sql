-- 0019 · STATO: APPLICATA su hrgxlpeejmeritpznowv (cavfc_0019_player_photos_storage)
-- Bucket privato, solo JPEG, max 1 MB (il frontend ridimensiona a 800 px e rimuove i metadati)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('player-photos', 'player-photos', false, 1048576, array['image/jpeg'])
on conflict (id) do nothing;

create or replace function football.photo_upload_allowed(p_name text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from football.player_profiles pp
    where pp.player_id = football.my_player_id()
      and pp.photo_consent_at is not null
      and p_name ~ ('^' || pp.player_id::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$')
  );
$$;

create or replace function football.photo_is_mine(p_name text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select football.my_player_id() is not null
     and split_part(p_name, '/', 1) = football.my_player_id()::text;
$$;

create or replace function football.photo_is_public(p_name text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from football.player_profiles pp
    join football.players p on p.id = pp.player_id
    join core.profiles pr on pr.id = p.user_id and pr.account_status = 'active'
    where pp.photo_path = p_name
      and pp.photo_consent_at is not null
      and pp.is_published
      and p.is_active and p.publication_allowed
  );
$$;

create policy photos_insert_own on storage.objects for insert to authenticated
  with check (bucket_id = 'player-photos' and football.photo_upload_allowed(name));
create policy photos_select_public on storage.objects for select to anon, authenticated
  using (bucket_id = 'player-photos' and football.photo_is_public(name));
create policy photos_select_own on storage.objects for select to authenticated
  using (bucket_id = 'player-photos' and football.photo_is_mine(name));
create policy photos_select_staff on storage.objects for select to authenticated
  using (bucket_id = 'player-photos' and core.is_staff());
create policy photos_delete_own on storage.objects for delete to authenticated
  using (bucket_id = 'player-photos' and football.photo_is_mine(name));
create policy photos_delete_staff on storage.objects for delete to authenticated
  using (bucket_id = 'player-photos' and core.is_staff());

create or replace function football.get_my_photo_path()
returns text language sql stable security definer set search_path = ''
as $$
  select pp.photo_path from football.player_profiles pp where pp.player_id = football.my_player_id();
$$;

create or replace function football.set_my_photo_path(p_path text)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  v_pid uuid := football.my_player_id();
  v_old text;
begin
  if v_pid is null then raise exception 'Nessun profilo giocatore collegato' using errcode = '42501'; end if;
  if not football.photo_upload_allowed(p_path) then
    raise exception 'Percorso non valido o consenso alla fotografia mancante' using errcode = '42501';
  end if;
  if not exists (select 1 from storage.objects where bucket_id = 'player-photos' and name = p_path) then
    raise exception 'File non trovato: carica prima la fotografia' using errcode = 'P0002';
  end if;
  select photo_path into v_old from football.player_profiles where player_id = v_pid;
  update football.player_profiles set photo_path = p_path, updated_at = now() where player_id = v_pid;
  perform security.log_event('player.photo_set', 'player', v_pid::text, '{}'::jsonb);
  return v_old;
end;
$$;

create or replace function football.clear_my_photo()
returns text language plpgsql security definer set search_path = ''
as $$
declare
  v_pid uuid := football.my_player_id();
  v_old text;
begin
  if v_pid is null then raise exception 'Nessun profilo giocatore collegato' using errcode = '42501'; end if;
  select photo_path into v_old from football.player_profiles where player_id = v_pid;
  update football.player_profiles set photo_path = null, updated_at = now() where player_id = v_pid;
  perform security.log_event('player.photo_cleared', 'player', v_pid::text, '{}'::jsonb);
  return v_old;
end;
$$;

create or replace function public.get_my_photo_path() returns text
language sql stable set search_path = '' as $$ select football.get_my_photo_path(); $$;
create or replace function public.set_my_photo_path(p_path text) returns text
language sql set search_path = '' as $$ select football.set_my_photo_path(p_path); $$;
create or replace function public.clear_my_photo() returns text
language sql set search_path = '' as $$ select football.clear_my_photo(); $$;

do $$
declare r record;
begin
  for r in select p.oid::regprocedure as sig, p.proname from pg_proc p
    where p.proname in ('photo_upload_allowed','photo_is_mine','photo_is_public','get_my_photo_path','set_my_photo_path','clear_my_photo')
      and p.pronamespace::regnamespace::text in ('football','public')
  loop
    execute format('revoke execute on function %s from public, anon', r.sig);
    execute format('grant execute on function %s to authenticated', r.sig);
    if r.proname = 'photo_is_public' then execute format('grant execute on function %s to anon', r.sig); end if;
  end loop;
end $$;
