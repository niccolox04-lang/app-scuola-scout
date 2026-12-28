-- =============================================================
-- CAV-FC · Migrazione 0008 · Nickname, classifica personale, prossime partite
-- Stato: SCRITTA, NON ESEGUITA.
-- =============================================================

-- Unicità del nickname senza distinzione tra maiuscole e minuscole
create unique index if not exists profiles_nickname_ci
  on core.profiles (lower(nickname))
  where nickname is not null;

-- Ridefinizione della protezione dei campi: include il nickname (set una sola volta)
create or replace function core.protect_profile_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_class_ok boolean := coalesce(current_setting('cav.class_assignment', true), '') = 'on';
  v_nick_ok  boolean := coalesce(current_setting('cav.nickname_assignment', true), '') = 'on';
begin
  if new.id is distinct from old.id then
    raise exception 'Campo protetto' using errcode = '42501';
  end if;
  if not core.has_role('admin') then
    if (new.class_year is distinct from old.class_year
        or new.class_section is distinct from old.class_section) and not v_class_ok then
      raise exception 'Campo protetto' using errcode = '42501';
    end if;
    if new.nickname is distinct from old.nickname and not v_nick_ok then
      raise exception 'Campo protetto' using errcode = '42501';
    end if;
    if new.account_status is distinct from old.account_status then
      raise exception 'Campo protetto' using errcode = '42501';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

-- Scelta del nickname: una sola volta, solo con classe valida, mai nomi riservati
create or replace function core.set_my_nickname(p_nickname text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := (select auth.uid());
  v_nick text := trim(p_nickname);
  v_cur  text;
begin
  if v_uid is null then
    raise exception 'Non autenticato' using errcode = '42501';
  end if;
  if not core.has_class(v_uid) then
    raise exception 'Completa prima la classe' using errcode = '42501';
  end if;
  if v_nick is null or v_nick !~ '^[A-Za-z0-9_]{3,20}$' then
    raise exception 'Il nickname deve avere da 3 a 20 caratteri: lettere, numeri o trattino basso'
      using errcode = '22023';
  end if;
  if lower(v_nick) = any (array[
    'admin', 'cavour', 'cav', 'cavfc', 'staff', 'team', 'moderatore',
    'support', 'segreteria', 'null', 'undefined', 'system'
  ]) then
    raise exception 'Nickname non disponibile' using errcode = '22023';
  end if;

  select nickname into v_cur from core.profiles where id = v_uid for update;
  if v_cur is not null then
    raise exception 'Il nickname è già impostato. Per modificarlo contatta la segreteria.'
      using errcode = '42501';
  end if;

  perform set_config('cav.nickname_assignment', 'on', true);
  begin
    update core.profiles set nickname = v_nick where id = v_uid;
  exception when unique_violation then
    raise exception 'Nickname già in uso, scegline un altro' using errcode = '23505';
  end;

  return v_nick;
end;
$$;

-- Posizione dell'utente in classifica (null se non ha ancora punti)
create or replace function game.my_rank()
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  with totals as (
    select t.user_id, sum(t.amount)::bigint as pts
    from game.point_transactions t
    group by t.user_id
  ),
  ranked as (
    select tot.user_id,
           row_number() over (order by tot.pts desc, p.nickname) as pos
    from totals tot
    join core.profiles p on p.id = tot.user_id
    where p.nickname is not null
      and p.class_year is not null
      and p.account_status = 'active'
  )
  select r.pos from ranked r where r.user_id = (select auth.uid());
$$;

-- -------------------------------------------------------------
-- Wrapper pubblici
-- -------------------------------------------------------------
create or replace function public.set_my_nickname(p_nickname text)
returns text
language sql
security invoker
set search_path = ''
as $$
  select core.set_my_nickname(p_nickname);
$$;

create or replace function public.my_rank()
returns bigint
language sql
stable
security invoker
set search_path = ''
as $$
  select game.my_rank();
$$;

-- Partite in programma e in corso (ultime tre ore incluse), con nomi delle squadre
create or replace function public.upcoming_matches(p_limit integer default 5)
returns table (
  id                    uuid,
  competition           text,
  kickoff_at            timestamptz,
  predictions_close_at  timestamptz,
  venue                 text,
  status                football.match_status,
  home_name             text,
  away_name             text,
  home_score            smallint,
  away_score            smallint,
  is_derby              boolean,
  is_cavour_home        boolean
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
  where m.status <> 'cancelled'
    and m.kickoff_at >= now() - interval '3 hours'
  order by m.kickoff_at
  limit least(greatest(p_limit, 1), 10);
$$;

-- Lo schema football serve solo per il wrapper: nessuna tabella è esposta direttamente
grant usage on schema football to anon, authenticated;

revoke all on function core.set_my_nickname(text) from public, anon;
grant execute on function core.set_my_nickname(text) to authenticated;
revoke all on function game.my_rank() from public, anon;
grant execute on function game.my_rank() to authenticated;

revoke all on function public.set_my_nickname(text) from public, anon;
grant execute on function public.set_my_nickname(text) to authenticated;
revoke all on function public.my_rank() from public, anon;
grant execute on function public.my_rank() to authenticated;
revoke all on function public.upcoming_matches(integer) from public;
grant execute on function public.upcoming_matches(integer) to anon, authenticated;
