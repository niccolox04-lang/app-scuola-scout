-- =============================================================
-- CAV-FC · Migrazione 0027 · Centro partita dal vivo
-- Eventi con assist, cambi e rigori; correzione degli eventi; titolari e panchina;
-- statistiche inserite dallo staff; reazioni. Nessun dato è generato in automatico:
-- ogni evento ha un autore dello staff e le correzioni finiscono nel registro di audit.
-- =============================================================

-- ---------- eventi ----------
alter table football.match_events
  add column if not exists related_player_id uuid references football.players (id) on delete set null,
  add column if not exists created_by uuid;
alter table football.match_events drop constraint match_events_kind_check;
alter table football.match_events add constraint match_events_kind_check
  check (kind in ('goal','own_goal','yellow','red','substitution','penalty_goal','penalty_missed','penalty_saved'));
-- goal: related = assist · substitution: player = esce, related = entra
alter table football.match_events add constraint match_events_related_check
  check (related_player_id is null
         or (kind in ('goal','substitution') and related_player_id is distinct from player_id));

alter table football.lineups add column if not exists is_starter boolean not null default true;

alter table football.matches
  add column if not exists half smallint check (half in (1, 2)),
  add column if not exists phase_started_at timestamptz;

-- Il minuto mostrato dal vivo parte da quando lo staff avvia ciascun tempo.
create or replace function football.on_match_phase()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.status is distinct from old.status then
    if new.status::text = 'live' then
      new.half := case when old.status::text = 'half_time' then 2 else 1 end;
      new.phase_started_at := now();
    elsif new.status::text = 'half_time' then
      new.half := 1;
      new.phase_started_at := null;
    else
      new.half := null;
      new.phase_started_at := null;
    end if;
  end if;
  return new;
end;
$$;
create trigger matches_phase before update of status on football.matches
  for each row execute function football.on_match_phase();

drop function public.add_match_event(uuid, smallint, text, uuid);
drop function football.add_match_event(uuid, smallint, text, uuid);

create function football.add_match_event(
  p_match uuid, p_minute smallint, p_kind text, p_player uuid, p_related uuid default null
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_id uuid;
begin
  if not core.is_staff() then raise exception 'Operazione riservata allo staff' using errcode = '42501'; end if;
  if not exists (select 1 from football.matches where id = p_match and status in ('live','half_time','finished')) then
    raise exception 'Gli eventi si registrano solo a partita iniziata' using errcode = '42501';
  end if;
  if p_minute is not null and p_minute not between 0 and 130 then
    raise exception 'Minuto non valido' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(array[p_player, p_related]) x
             where x is not null and not exists (select 1 from football.players p where p.id = x and p.is_active)) then
    raise exception 'Giocatore non valido' using errcode = '22023';
  end if;
  if p_related is not null and (p_kind not in ('goal','substitution') or p_related = p_player) then
    raise exception 'Secondo giocatore non ammesso per questo evento' using errcode = '22023';
  end if;
  if p_kind = 'substitution' and (p_player is null or p_related is null) then
    raise exception 'Indica chi esce e chi entra' using errcode = '22023';
  end if;

  insert into football.match_events (match_id, player_id, minute, kind, related_player_id, created_by)
  values (p_match, p_player, p_minute, p_kind, p_related, (select auth.uid()))
  returning id into v_id;
  perform security.log_event('match.event_added', 'match', p_match::text, jsonb_build_object('kind', p_kind));
  return v_id;
end;
$$;

-- Correzione: l'evento sbagliato si elimina e si reinserisce; resta traccia nell'audit.
create or replace function football.delete_match_event(p_event uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare e football.match_events;
begin
  if not core.is_staff() then raise exception 'Operazione riservata allo staff' using errcode = '42501'; end if;
  delete from football.match_events where id = p_event returning * into e;
  if not found then raise exception 'Evento non trovato' using errcode = 'P0002'; end if;
  perform security.log_event('match.event_deleted', 'match', e.match_id::text,
    jsonb_build_object('kind', e.kind, 'minute', e.minute));
end;
$$;

-- ---------- titolari e panchina ----------
create or replace function football.set_match_squad(p_match uuid, p_starters uuid[], p_bench uuid[])
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_all uuid[] := coalesce(p_starters, '{}') || coalesce(p_bench, '{}');
begin
  if not core.is_staff() then raise exception 'Operazione riservata allo staff' using errcode = '42501'; end if;
  if not exists (select 1 from football.matches where id = p_match and status <> 'cancelled') then
    raise exception 'Partita non disponibile' using errcode = 'P0002';
  end if;
  if coalesce(cardinality(p_starters), 0) not between 1 and 11 or cardinality(v_all) > 40 then
    raise exception 'Indica da 1 a 11 titolari (massimo 40 in distinta)' using errcode = '22023';
  end if;
  if cardinality(v_all) <> (select count(distinct x) from unnest(v_all) x) then
    raise exception 'Giocatori duplicati nella distinta' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(v_all) x
             where not exists (select 1 from football.players p where p.id = x and p.is_active)) then
    raise exception 'Giocatore non valido' using errcode = '22023';
  end if;
  delete from football.lineups where match_id = p_match;
  insert into football.lineups (match_id, player_id, is_starter)
  select p_match, x, x = any (p_starters) from unnest(v_all) x;
  perform security.log_event('lineup.set', 'match', p_match::text,
    jsonb_build_object('starters', cardinality(p_starters), 'total', cardinality(v_all)));
end;
$$;

-- Chi è sceso davvero in campo: titolari più subentrati.
create or replace function football.played_players(p_match uuid)
returns setof uuid language sql stable security definer set search_path = ''
as $$
  select l.player_id from football.lineups l where l.match_id = p_match and l.is_starter
  union
  select e.related_player_id from football.match_events e
  where e.match_id = p_match and e.kind = 'substitution' and e.related_player_id is not null;
$$;

create or replace function public.match_lineup(p_match uuid)
returns table (player_id uuid, display_name text, shirt_number smallint)
language sql stable security definer set search_path = ''
as $$
  select p.id, football.public_label(p.id), p.shirt_number
  from football.players p
  where p.id in (select football.played_players(p_match))
  order by p.shirt_number nulls last;
$$;

create or replace function community.cast_mvp_vote(p_match uuid, p_player uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare m football.matches;
begin
  if not core.has_class((select auth.uid())) then
    raise exception 'Completa il profilo con la classe per partecipare' using errcode = '42501';
  end if;
  select * into m from football.matches where id = p_match;
  if not found or m.status <> 'finished' or now() > m.kickoff_at + interval '7 days' then
    raise exception 'Votazione non disponibile per questa partita' using errcode = '42501';
  end if;
  if not exists (select 1 from football.lineups where match_id = p_match) then
    raise exception 'Formazione non ancora registrata' using errcode = '42501';
  end if;
  if p_player not in (select football.played_players(p_match)) then
    raise exception 'Il giocatore non è sceso in campo' using errcode = '22023';
  end if;
  if exists (select 1 from football.players p where p.id = p_player and p.user_id = (select auth.uid())) then
    raise exception 'Non puoi votare per te stesso' using errcode = '42501';
  end if;
  begin
    insert into community.mvp_votes (match_id, user_id, player_id)
    values (p_match, (select auth.uid()), p_player);
  exception when unique_violation then
    raise exception 'Hai già votato per questa partita' using errcode = '23505';
  end;
end;
$$;

-- ---------- statistiche inserite dallo staff ----------
create table football.match_stats (
  match_id   uuid not null references football.matches (id) on delete cascade,
  key        text not null check (key in ('possession','shots','shots_on','corners','fouls','saves')),
  cavour     smallint not null check (cavour between 0 and 200),
  opponent   smallint not null check (opponent between 0 and 200),
  updated_by uuid,
  updated_at timestamptz not null default now(),
  primary key (match_id, key)
);
alter table football.match_stats enable row level security;
revoke all on football.match_stats from anon, authenticated;

create or replace function football.set_match_stat(p_match uuid, p_key text, p_cavour smallint, p_opponent smallint)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not core.is_staff() then raise exception 'Operazione riservata allo staff' using errcode = '42501'; end if;
  if not exists (select 1 from football.matches where id = p_match and status in ('live','half_time','finished')) then
    raise exception 'Le statistiche si inseriscono solo a partita iniziata' using errcode = '42501';
  end if;
  if p_cavour is null and p_opponent is null then
    delete from football.match_stats where match_id = p_match and key = p_key;
    return;
  end if;
  if p_cavour is null or p_opponent is null then
    raise exception 'Inserisci entrambi i valori' using errcode = '22023';
  end if;
  if p_key = 'possession' and p_cavour + p_opponent <> 100 then
    raise exception 'Il possesso palla deve sommare a 100' using errcode = '22023';
  end if;
  insert into football.match_stats (match_id, key, cavour, opponent, updated_by)
  values (p_match, p_key, p_cavour, p_opponent, (select auth.uid()))
  on conflict (match_id, key) do update
    set cavour = excluded.cavour, opponent = excluded.opponent,
        updated_by = excluded.updated_by, updated_at = now();
end;
$$;

-- ---------- reazioni agli eventi (nessun testo libero) ----------
create table community.event_reactions (
  event_id   uuid not null references football.match_events (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  code       text not null check (code in ('applause','fire','wow','sad')),
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);
alter table community.event_reactions enable row level security;
revoke all on community.event_reactions from anon, authenticated;

create or replace function community.react_event(p_event uuid, p_code text)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid());
begin
  if not core.has_class(v_uid) then
    raise exception 'Completa il profilo con la classe per partecipare' using errcode = '42501';
  end if;
  if not exists (select 1 from football.match_events where id = p_event) then
    raise exception 'Evento non trovato' using errcode = 'P0002';
  end if;
  if p_code is null then
    delete from community.event_reactions where event_id = p_event and user_id = v_uid;
  else
    insert into community.event_reactions (event_id, user_id, code) values (p_event, v_uid, p_code)
    on conflict (event_id, user_id) do update set code = excluded.code, created_at = now();
  end if;
end;
$$;

-- ---------- tutto il centro partita in una chiamata ----------
-- I nomi passano da public_label: chi non è pubblicato appare solo con il numero.
create or replace function football.match_center(p_match uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_staff boolean := core.is_staff();
  m football.matches;
begin
  if v_uid is null or not exists (select 1 from core.profiles where id = v_uid and account_status = 'active') then
    raise exception 'Accesso richiesto' using errcode = '42501';
  end if;
  select * into m from football.matches where id = p_match;
  if not found then raise exception 'Partita inesistente' using errcode = 'P0002'; end if;
  return jsonb_build_object(
    'status', m.status, 'half', m.half, 'phase_started_at', m.phase_started_at,
    'server_now', now(),
    'events', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', e.id, 'minute', e.minute, 'kind', e.kind,
        'player', case when e.player_id is null then null else football.public_label(e.player_id) end,
        'related', case when e.related_player_id is null then null else football.public_label(e.related_player_id) end,
        'reactions', (select coalesce(jsonb_object_agg(c.code, c.n), '{}'::jsonb) from (
            select r.code, count(*) as n from community.event_reactions r where r.event_id = e.id group by r.code) c),
        'mine', (select r.code from community.event_reactions r where r.event_id = e.id and r.user_id = v_uid)
      ) order by e.minute nulls last, e.created_at), '[]'::jsonb)
      from football.match_events e where e.match_id = p_match),
    'squad', (select coalesce(jsonb_agg(jsonb_build_object(
        'player_id', p.id, 'name', football.public_label(p.id), 'number', p.shirt_number, 'role', p.role,
        'starter', l.is_starter,
        'on_field', p.id in (select football.played_players(p_match))
          and not exists (select 1 from football.match_events e
                          where e.match_id = p_match and e.kind = 'substitution' and e.player_id = p.id)
          and not exists (select 1 from football.match_events e
                          where e.match_id = p_match and e.kind = 'red' and e.player_id = p.id)
      ) order by l.is_starter desc, p.shirt_number nulls last), '[]'::jsonb)
      from football.lineups l join football.players p on p.id = l.player_id where l.match_id = p_match),
    -- Convocati: solo profili pubblicati; lo staff vede la distinta completa nella propria area.
    'callups', (select coalesce(jsonb_agg(jsonb_build_object(
        'name', football.public_label(p.id), 'number', p.shirt_number,
        'available', c.status <> 'declined'
      ) order by p.shirt_number nulls last), '[]'::jsonb)
      from football.callups c
      join football.players p on p.id = c.player_id
      join football.player_profiles pp on pp.player_id = p.id and pp.is_published
      where c.match_id = p_match and p.publication_allowed),
    'stats', (select coalesce(jsonb_agg(jsonb_build_object('key', s.key, 'cavour', s.cavour, 'opponent', s.opponent)
        order by s.key), '[]'::jsonb) from football.match_stats s where s.match_id = p_match),
    'can_manage', v_staff
  );
end;
$$;

-- ---------- statistiche di stagione: rigori segnati e assist ----------
create or replace function football.season_stats()
returns jsonb language sql stable security definer set search_path = ''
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
      (select count(*) from games g where v.id in (select football.played_players(g.id))) as appearances,
      (select count(*) from football.match_events e join games g on g.id = e.match_id
         where e.player_id = v.id and e.kind in ('goal','penalty_goal')) as goals,
      (select count(*) from football.match_events e join games g on g.id = e.match_id
         where e.related_player_id = v.id and e.kind = 'goal') as assists,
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
        'appearances', appearances, 'goals', goals, 'assists', assists, 'yellow', yellow, 'red', red)
        order by goals desc, assists desc, appearances desc, name), '[]'::jsonb)
      from per_player where appearances + goals + assists + yellow + red > 0)
  ) end;
$$;

-- ---------- wrapper pubblici ----------
create function public.add_match_event(p_match uuid, p_minute smallint, p_kind text, p_player uuid, p_related uuid default null)
returns uuid language sql set search_path = ''
as $$ select football.add_match_event(p_match, p_minute, p_kind, p_player, p_related); $$;
create or replace function public.delete_match_event(p_event uuid) returns void language sql set search_path = ''
as $$ select football.delete_match_event(p_event); $$;
create or replace function public.set_match_squad(p_match uuid, p_starters uuid[], p_bench uuid[]) returns void language sql set search_path = ''
as $$ select football.set_match_squad(p_match, p_starters, p_bench); $$;
create or replace function public.set_match_stat(p_match uuid, p_key text, p_cavour smallint, p_opponent smallint) returns void language sql set search_path = ''
as $$ select football.set_match_stat(p_match, p_key, p_cavour, p_opponent); $$;
create or replace function public.react_event(p_event uuid, p_code text) returns void language sql set search_path = ''
as $$ select community.react_event(p_event, p_code); $$;
create or replace function public.match_center(p_match uuid) returns jsonb language sql stable set search_path = ''
as $$ select football.match_center(p_match); $$;

grant usage on schema football, community to authenticated;
revoke all on function football.on_match_phase() from public, anon, authenticated;
revoke all on function football.played_players(uuid) from public, anon, authenticated;
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig from pg_proc p
    where p.pronamespace::regnamespace::text in ('football','community','public')
      and p.proname in ('add_match_event','delete_match_event','set_match_squad','set_match_stat','react_event','match_center')
  loop
    execute format('revoke execute on function %s from public, anon', r.sig);
    execute format('grant execute on function %s to authenticated', r.sig);
  end loop;
end $$;
