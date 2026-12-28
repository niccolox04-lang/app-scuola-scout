-- =============================================================
-- CAV-FC · Migrazione 0012 · Gestione giocatori, presenze per partita
-- Stato: SCRITTA, NON ESEGUITA.
-- =============================================================

-- Numero di maglia unico tra i giocatori attivi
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
  if p_name is null or char_length(trim(p_name)) not between 2 and 40 then
    raise exception 'Il nome deve avere da 2 a 40 caratteri' using errcode = '22023';
  end if;
  if p_number is not null and p_number not between 1 and 99 then
    raise exception 'Numero di maglia fuori intervallo (1–99)' using errcode = '22023';
  end if;
  if p_number is not null and exists (
    select 1 from football.players where shirt_number = p_number and is_active
  ) then
    raise exception 'Numero di maglia già assegnato a un giocatore attivo' using errcode = '23505';
  end if;
  if p_role is not null and p_role not in ('GK', 'DEF', 'MID', 'FWD') then
    raise exception 'Ruolo non valido' using errcode = '22023';
  end if;
  if p_bio is not null and char_length(p_bio) > 400 then
    raise exception 'La presentazione supera 400 caratteri' using errcode = '22023';
  end if;

  insert into football.players (display_name, shirt_number, role, bio, is_active)
  values (trim(p_name), p_number, p_role, nullif(trim(p_bio), ''), true)
  returning id into v_id;

  perform security.log_event('player.created', 'player', v_id::text, '{}'::jsonb);
  return v_id;
end;
$$;

-- Modifica e disattivazione. La foto non viene toccata qui.
create or replace function football.update_player(
  p_player uuid, p_name text, p_number smallint, p_role text, p_bio text, p_active boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not core.is_staff() then
    raise exception 'Operazione riservata allo staff' using errcode = '42501';
  end if;
  if not exists (select 1 from football.players where id = p_player) then
    raise exception 'Giocatore inesistente' using errcode = 'P0002';
  end if;
  if p_name is null or char_length(trim(p_name)) not between 2 and 40 then
    raise exception 'Il nome deve avere da 2 a 40 caratteri' using errcode = '22023';
  end if;
  if p_number is not null and p_number not between 1 and 99 then
    raise exception 'Numero di maglia fuori intervallo (1–99)' using errcode = '22023';
  end if;
  if p_number is not null and exists (
    select 1 from football.players
    where shirt_number = p_number and is_active and id <> p_player
  ) then
    raise exception 'Numero di maglia già assegnato a un giocatore attivo' using errcode = '23505';
  end if;
  if p_role is not null and p_role not in ('GK', 'DEF', 'MID', 'FWD') then
    raise exception 'Ruolo non valido' using errcode = '22023';
  end if;
  if p_bio is not null and char_length(p_bio) > 400 then
    raise exception 'La presentazione supera 400 caratteri' using errcode = '22023';
  end if;

  update football.players
     set display_name = trim(p_name),
         shirt_number = p_number,
         role = p_role,
         bio = nullif(trim(p_bio), ''),
         is_active = coalesce(p_active, is_active)
   where id = p_player;

  perform security.log_event('player.updated', 'player', p_player::text,
    jsonb_build_object('active', p_active));
end;
$$;

-- Rosa completa per lo staff, inclusi i giocatori disattivati
create or replace function football.roster_all()
returns table (
  player_id uuid, display_name text, shirt_number smallint,
  role text, bio text, is_active boolean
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
  select p.id, p.display_name, p.shirt_number, p.role, p.bio, p.is_active
  from football.players p
  order by p.is_active desc, p.shirt_number nulls last, p.display_name;
end;
$$;

-- Presenze di una partita per lo staff: nickname, orario, metodo, stato. Nessuna email.
create or replace function football.match_attendance_list(p_match uuid)
returns table (
  user_id uuid, nickname text, verified_at timestamptz,
  method text, voided boolean, void_reason text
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
  select a.user_id, pr.nickname, a.verified_at, a.method,
         (a.voided_at is not null), a.void_reason
  from football.match_attendance a
  left join core.profiles pr on pr.id = a.user_id
  where a.match_id = p_match
  order by a.verified_at;
end;
$$;

-- -------------------------------------------------------------
-- Wrapper pubblici
-- -------------------------------------------------------------
create or replace function public.update_player(
  p_player uuid, p_name text, p_number smallint, p_role text, p_bio text, p_active boolean
)
returns void language sql security invoker set search_path = ''
as $$ select football.update_player(p_player, p_name, p_number, p_role, p_bio, p_active); $$;

create or replace function public.roster_all()
returns table (player_id uuid, display_name text, shirt_number smallint,
  role text, bio text, is_active boolean)
language sql security invoker set search_path = ''
as $$ select * from football.roster_all(); $$;

create or replace function public.match_attendance_list(p_match uuid)
returns table (user_id uuid, nickname text, verified_at timestamptz,
  method text, voided boolean, void_reason text)
language sql security invoker set search_path = ''
as $$ select * from football.match_attendance_list(p_match); $$;

-- -------------------------------------------------------------
-- Grant
-- -------------------------------------------------------------
revoke all on function football.create_player(text, smallint, text, text) from public, anon;
grant execute on function football.create_player(text, smallint, text, text) to authenticated;
revoke all on function football.update_player(uuid, text, smallint, text, text, boolean) from public, anon;
grant execute on function football.update_player(uuid, text, smallint, text, text, boolean) to authenticated;
revoke all on function football.roster_all() from public, anon;
grant execute on function football.roster_all() to authenticated;
revoke all on function football.match_attendance_list(uuid) from public, anon;
grant execute on function football.match_attendance_list(uuid) to authenticated;

revoke all on function public.update_player(uuid, text, smallint, text, text, boolean) from public, anon;
grant execute on function public.update_player(uuid, text, smallint, text, text, boolean) to authenticated;
revoke all on function public.roster_all() from public, anon;
grant execute on function public.roster_all() to authenticated;
revoke all on function public.match_attendance_list(uuid) from public, anon;
grant execute on function public.match_attendance_list(uuid) to authenticated;
