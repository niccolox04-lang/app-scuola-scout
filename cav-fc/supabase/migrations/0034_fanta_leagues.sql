-- =============================================================
-- CAV-FC · Migrazione 0034 · Leghe private di Fanta-Cav
-- Gruppi di amici o di classe con codice d'invito. Chi entra vede solo nickname, nome squadra e punti
-- dei membri della stessa lega. Nessun denaro, nessun premio. Tentativi di codice limitati.
-- =============================================================

create table fantasy.leagues (
  id         uuid primary key default gen_random_uuid(),
  season_id  uuid not null references fantasy.seasons (id) on delete cascade,
  owner_id   uuid not null references auth.users (id) on delete cascade,
  name       text not null check (char_length(name) between 3 and 30),
  code       text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  created_at timestamptz not null default now()
);
create table fantasy.league_members (
  league_id uuid not null references fantasy.leagues (id) on delete cascade,
  user_id   uuid not null references auth.users (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (league_id, user_id)
);
create index league_members_user_idx on fantasy.league_members (user_id);
alter table fantasy.leagues enable row level security;
alter table fantasy.league_members enable row level security;
revoke all on fantasy.leagues, fantasy.league_members from public, anon, authenticated;

create or replace function fantasy.create_league(p_name text)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := fantasy.require_member();
  s fantasy.seasons := fantasy.active_season();
  v_code text;
  v_id uuid;
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  i int;
begin
  if char_length(btrim(coalesce(p_name, ''))) not between 3 and 30 then
    raise exception 'Il nome della lega deve avere da 3 a 30 caratteri' using errcode = '22023';
  end if;
  if (select count(*) from fantasy.leagues where owner_id = v_uid and season_id = s.id) >= 3 then
    raise exception 'Puoi creare al massimo 3 leghe' using errcode = '42501';
  end if;
  loop
    v_code := '';
    for i in 1..6 loop
      v_code := v_code || substr(v_alphabet, 1 + floor(random() * 32)::int, 1);
    end loop;
    exit when not exists (select 1 from fantasy.leagues where code = v_code);
  end loop;
  insert into fantasy.leagues (season_id, owner_id, name, code) values (s.id, v_uid, btrim(p_name), v_code) returning id into v_id;
  insert into fantasy.league_members (league_id, user_id) values (v_id, v_uid);
  return v_code;
end;
$$;

-- Restituisce il nome della lega, oppure null se il codice non esiste (il tentativo viene comunque contato).
create or replace function fantasy.join_league(p_code text)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := fantasy.require_member();
  s fantasy.seasons := fantasy.active_season();
  l fantasy.leagues;
begin
  if not security.consume_rate_limit('league:' || v_uid::text, 8, interval '10 minutes') then
    raise exception 'Troppi tentativi: riprova tra qualche minuto' using errcode = '54000';
  end if;
  select * into l from fantasy.leagues where code = upper(btrim(coalesce(p_code, ''))) and season_id = s.id;
  if not found then return null; end if;
  if exists (select 1 from fantasy.league_members where league_id = l.id and user_id = v_uid) then return l.name; end if;
  if (select count(*) from fantasy.league_members where league_id = l.id) >= 30 then
    raise exception 'La lega è piena' using errcode = '53400';
  end if;
  if (select count(*) from fantasy.league_members m join fantasy.leagues x on x.id = m.league_id
        where m.user_id = v_uid and x.season_id = s.id) >= 10 then
    raise exception 'Puoi stare al massimo in 10 leghe' using errcode = '42501';
  end if;
  insert into fantasy.league_members (league_id, user_id) values (l.id, v_uid);
  return l.name;
end;
$$;

create or replace function fantasy.leave_league(p_league uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := fantasy.require_member(); l fantasy.leagues;
begin
  select * into l from fantasy.leagues where id = p_league;
  if not found then raise exception 'Lega non trovata' using errcode = 'P0002'; end if;
  if l.owner_id = v_uid then
    delete from fantasy.leagues where id = p_league;  -- il creatore che esce chiude la lega
  else
    delete from fantasy.league_members where league_id = p_league and user_id = v_uid;
  end if;
end;
$$;

create or replace function fantasy.remove_member(p_league uuid, p_nickname text)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := fantasy.require_member(); v_target uuid;
begin
  if not exists (select 1 from fantasy.leagues where id = p_league and owner_id = v_uid) then
    raise exception 'Solo chi ha creato la lega può rimuovere membri' using errcode = '42501';
  end if;
  select id into v_target from core.profiles where lower(nickname) = lower(btrim(coalesce(p_nickname, '')));
  if v_target is null or v_target = v_uid then raise exception 'Membro non valido' using errcode = '22023'; end if;
  delete from fantasy.league_members where league_id = p_league and user_id = v_target;
end;
$$;

create or replace function fantasy.my_leagues()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid()); s fantasy.seasons;
begin
  if v_uid is null or not exists (select 1 from core.profiles where id = v_uid and account_status = 'active') then
    raise exception 'Accesso richiesto' using errcode = '42501';
  end if;
  select * into s from fantasy.seasons where is_active;
  if not found then return '[]'::jsonb; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'id', l.id, 'name', l.name, 'owner', l.owner_id = v_uid,
      'code', case when l.owner_id = v_uid then l.code end,
      'members', (select coalesce(jsonb_agg(row_to_json(x) order by x.rank, x.nickname), '[]'::jsonb) from (
          select pr.nickname,
                 case when t.id is null then null
                      when t.hidden and t.user_id <> v_uid then 'Squadra nascosta' else t.name end as team,
                 pr.id = v_uid as mine,
                 coalesce(sum(ts.points), 0) as points,
                 rank() over (order by coalesce(sum(ts.points), 0) desc) as rank
          from fantasy.league_members m
          join core.profiles pr on pr.id = m.user_id and pr.account_status = 'active'
          left join fantasy.teams t on t.user_id = m.user_id and t.season_id = s.id
          left join fantasy.team_scores ts on ts.team_id = t.id
          where m.league_id = l.id
          group by pr.id, pr.nickname, t.id, t.name, t.hidden, t.user_id) x)
    ) order by l.created_at), '[]'::jsonb)
    from fantasy.leagues l
    where l.season_id = s.id and exists (select 1 from fantasy.league_members me where me.league_id = l.id and me.user_id = v_uid));
end;
$$;

create or replace function public.fantasy_create_league(p_name text) returns text language sql set search_path = ''
as $$ select fantasy.create_league(p_name); $$;
create or replace function public.fantasy_join_league(p_code text) returns text language sql set search_path = ''
as $$ select fantasy.join_league(p_code); $$;
create or replace function public.fantasy_leave_league(p_league uuid) returns void language sql set search_path = ''
as $$ select fantasy.leave_league(p_league); $$;
create or replace function public.fantasy_remove_member(p_league uuid, p_nickname text) returns void language sql set search_path = ''
as $$ select fantasy.remove_member(p_league, p_nickname); $$;
create or replace function public.fantasy_my_leagues() returns jsonb language sql stable set search_path = ''
as $$ select fantasy.my_leagues(); $$;

do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig from pg_proc p
    where (p.pronamespace::regnamespace::text = 'fantasy'
           and p.proname in ('create_league','join_league','leave_league','remove_member','my_leagues'))
       or (p.pronamespace::regnamespace::text = 'public'
           and p.proname in ('fantasy_create_league','fantasy_join_league','fantasy_leave_league','fantasy_remove_member','fantasy_my_leagues'))
  loop
    execute format('revoke execute on function %s from public, anon', r.sig);
    execute format('grant execute on function %s to authenticated', r.sig);
  end loop;
end $$;
