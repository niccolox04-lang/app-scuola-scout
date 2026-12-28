-- =============================================================
-- CAV-FC · Migrazione 0028 · Fantacalcio Cavour
-- Gioco gratuito: crediti virtuali, nessun denaro, premio o pagamento.
-- Un calciatore compare solo se è pubblicato, autorizzato e ha scelto di partecipare.
-- I punti nascono solo da dati registrati dallo staff e validati partita per partita.
-- La formazione che conta è l'ultima salvata prima del calcio d'inizio: non serve alcun processo pianificato.
-- =============================================================

create schema if not exists fantasy;

alter table football.players add column if not exists fantasy_opt_in_at timestamptz;
alter table football.consent_log drop constraint consent_log_kind_check;
alter table football.consent_log add constraint consent_log_kind_check
  check (kind in ('publication','photo','email_announcements','email_callups','email_decisions','fantasy'));

create table fantasy.seasons (
  id                   uuid primary key default gen_random_uuid(),
  name                 text not null check (char_length(name) between 3 and 40),
  format               smallint not null check (format in (5, 7, 8, 11)),
  bench_size           smallint not null check (bench_size between 0 and 7),
  budget               smallint not null check (budget between 20 and 1000),
  captain_multiplier   numeric(2,1) not null default 2 check (captain_multiplier between 1 and 3),
  transfers_per_window smallint not null default 2 check (transfers_per_window between 0 and 18),
  is_active            boolean not null default true,
  created_by           uuid,
  created_at           timestamptz not null default now()
);
create unique index fantasy_one_active on fantasy.seasons (is_active) where is_active;

create table fantasy.listings (
  season_id  uuid not null references fantasy.seasons (id) on delete cascade,
  player_id  uuid not null references football.players (id) on delete cascade,
  price      smallint not null check (price between 1 and 100),
  available  boolean not null default true,
  note       text check (char_length(note) <= 120),
  primary key (season_id, player_id)
);

create table fantasy.rules (
  season_id uuid not null references fantasy.seasons (id) on delete cascade,
  code      text not null check (code in ('played','goal','assist','penalty_goal','penalty_missed','penalty_saved',
                                          'own_goal','yellow','red','win','draw','clean_sheet','mvp')),
  points    smallint not null check (points between -20 and 20),
  primary key (season_id, code)
);

create table fantasy.teams (
  id         uuid primary key default gen_random_uuid(),
  season_id  uuid not null references fantasy.seasons (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  name       text not null check (char_length(name) between 3 and 30),
  hidden     boolean not null default false,
  created_at timestamptz not null default now(),
  unique (season_id, user_id)
);
create unique index fantasy_team_name on fantasy.teams (season_id, lower(name));

-- Storico delle formazioni: mai modificate, solo aggiunte.
create table fantasy.lineup_versions (
  id        bigint generated always as identity primary key,
  team_id   uuid not null references fantasy.teams (id) on delete cascade,
  saved_at  timestamptz not null default clock_timestamp(),
  module    text not null,
  starters  uuid[] not null,
  bench     uuid[] not null,
  captain   uuid not null,
  vice      uuid not null,
  prices    jsonb not null
);
create index fantasy_versions_idx on fantasy.lineup_versions (team_id, saved_at desc);

create table fantasy.windows (
  id        uuid primary key default gen_random_uuid(),
  season_id uuid not null references fantasy.seasons (id) on delete cascade,
  opens_at  timestamptz not null,
  closes_at timestamptz not null,
  check (closes_at > opens_at)
);

create table fantasy.adjustments (
  id         uuid primary key default gen_random_uuid(),
  season_id  uuid not null references fantasy.seasons (id) on delete cascade,
  match_id   uuid not null references football.matches (id) on delete cascade,
  player_id  uuid not null references football.players (id) on delete cascade,
  points     smallint not null check (points between -20 and 20 and points <> 0),
  reason     text not null check (char_length(reason) between 5 and 200),
  created_by uuid,
  created_at timestamptz not null default now()
);

create table fantasy.validations (
  season_id    uuid not null references fantasy.seasons (id) on delete cascade,
  match_id     uuid not null references football.matches (id) on delete cascade,
  validated_at timestamptz not null default now(),
  validated_by uuid,
  needs_review boolean not null default false,
  primary key (season_id, match_id)
);

create table fantasy.player_scores (
  season_id uuid not null references fantasy.seasons (id) on delete cascade,
  match_id  uuid not null references football.matches (id) on delete cascade,
  player_id uuid not null references football.players (id) on delete cascade,
  played    boolean not null,
  points    smallint not null,
  breakdown jsonb not null,
  primary key (season_id, match_id, player_id)
);

create table fantasy.team_scores (
  season_id uuid not null references fantasy.seasons (id) on delete cascade,
  match_id  uuid not null references football.matches (id) on delete cascade,
  team_id   uuid not null references fantasy.teams (id) on delete cascade,
  points    numeric(6,1) not null,
  detail    jsonb not null,
  primary key (match_id, team_id)
);

do $$
declare t text;
begin
  foreach t in array array['seasons','listings','rules','teams','lineup_versions','windows','adjustments','validations','player_scores','team_scores']
  loop
    execute format('alter table fantasy.%I enable row level security', t);
    execute format('revoke all on fantasy.%I from public, anon, authenticated', t);
  end loop;
end $$;

-- ---------- chi può comparire ----------
create or replace function fantasy.eligible(p_player uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from football.players p
    join football.player_profiles pp on pp.player_id = p.id and pp.is_published
    join core.profiles pr on pr.id = p.user_id and pr.account_status = 'active'
    where p.id = p_player and p.is_active and p.publication_allowed
      and p.fantasy_opt_in_at is not null and p.role is not null);
$$;

create or replace function fantasy.require_member()
returns uuid language plpgsql stable security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid());
begin
  if not core.has_class(v_uid) then
    raise exception 'Completa il profilo con la classe per partecipare' using errcode = '42501';
  end if;
  return v_uid;
end;
$$;

create or replace function fantasy.require_staff()
returns void language plpgsql stable security definer set search_path = ''
as $$
begin
  if not core.is_staff() then raise exception 'Operazione riservata allo staff' using errcode = '42501'; end if;
end;
$$;

create or replace function fantasy.active_season()
returns fantasy.seasons language plpgsql stable security definer set search_path = ''
as $$
declare s fantasy.seasons;
begin
  select * into s from fantasy.seasons where is_active;
  if not found then raise exception 'Il Fantacalcio non è ancora aperto' using errcode = 'P0002'; end if;
  return s;
end;
$$;

-- Moduli ammessi: difensori-centrocampisti-attaccanti, più un portiere.
create or replace function fantasy.modules(p_format smallint)
returns text[] language sql immutable set search_path = ''
as $$
  select case p_format
    when 5 then array['1-2-1','2-1-1','1-1-2']
    when 7 then array['2-3-1','3-2-1','2-2-2']
    when 8 then array['3-3-1','2-4-1','3-2-2']
    else array['4-4-2','4-3-3','3-5-2','4-5-1','3-4-3'] end;
$$;

-- ---------- consenso del calciatore ----------
create or replace function fantasy.set_opt_in(p_on boolean, p_document text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := fantasy.require_member();
  p football.players;
begin
  select * into p from football.players where user_id = v_uid for update;
  if not found then raise exception 'Non risulti collegato a un giocatore della rosa' using errcode = '42501'; end if;
  if char_length(coalesce(p_document, '')) not between 1 and 40 then
    raise exception 'Versione del documento mancante' using errcode = '22023';
  end if;
  if p_on and not exists (
    select 1 from football.player_profiles pp where pp.player_id = p.id and pp.is_published and p.publication_allowed) then
    raise exception 'Prima il tuo profilo deve essere pubblicato nella sezione Squadra' using errcode = '42501';
  end if;
  if (p.fantasy_opt_in_at is not null) = p_on then return; end if;
  update football.players set fantasy_opt_in_at = case when p_on then now() end where id = p.id;
  insert into football.consent_log (user_id, kind, action, document_version)
  values (v_uid, 'fantasy', case when p_on then 'grant' else 'revoke' end, p_document);
end;
$$;

-- ---------- gestione (staff) ----------
create or replace function fantasy.create_season(
  p_name text, p_format smallint, p_bench smallint, p_budget smallint, p_multiplier numeric, p_transfers smallint
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_id uuid;
begin
  perform fantasy.require_staff();
  if char_length(btrim(coalesce(p_name, ''))) not between 3 and 40 then
    raise exception 'Il nome della stagione deve avere da 3 a 40 caratteri' using errcode = '22023';
  end if;
  update fantasy.seasons set is_active = false where is_active;
  insert into fantasy.seasons (name, format, bench_size, budget, captain_multiplier, transfers_per_window, created_by)
  values (btrim(p_name), p_format, p_bench, p_budget, p_multiplier, p_transfers, (select auth.uid()))
  returning id into v_id;
  insert into fantasy.rules (season_id, code, points)
  select v_id, r.code, r.points from (values
    ('played', 2), ('goal', 5), ('assist', 3), ('penalty_goal', 4), ('penalty_missed', -3), ('penalty_saved', 4),
    ('own_goal', -2), ('yellow', -1), ('red', -3), ('win', 2), ('draw', 1), ('clean_sheet', 3), ('mvp', 3)
  ) as r(code, points);
  perform security.log_event('fantasy.season_created', 'fantasy_season', v_id::text, '{}'::jsonb);
  return v_id;
end;
$$;

create or replace function fantasy.set_listing(p_player uuid, p_price smallint, p_available boolean, p_note text)
returns void language plpgsql security definer set search_path = ''
as $$
declare s fantasy.seasons;
begin
  perform fantasy.require_staff();
  s := fantasy.active_season();
  if not fantasy.eligible(p_player) then
    raise exception 'Il giocatore non ha autorizzato la partecipazione al Fantacalcio' using errcode = '42501';
  end if;
  insert into fantasy.listings (season_id, player_id, price, available, note)
  values (s.id, p_player, p_price, coalesce(p_available, true), nullif(btrim(coalesce(p_note, '')), ''))
  on conflict (season_id, player_id) do update
    set price = excluded.price, available = excluded.available, note = excluded.note;
end;
$$;

create or replace function fantasy.set_rule(p_code text, p_points smallint)
returns void language plpgsql security definer set search_path = ''
as $$
declare s fantasy.seasons;
begin
  perform fantasy.require_staff();
  s := fantasy.active_season();
  if exists (select 1 from fantasy.validations where season_id = s.id) then
    raise exception 'Il regolamento non si cambia dopo la prima partita validata' using errcode = '42501';
  end if;
  update fantasy.rules set points = p_points where season_id = s.id and code = p_code;
  if not found then raise exception 'Regola sconosciuta' using errcode = '22023'; end if;
  perform security.log_event('fantasy.rule_changed', 'fantasy_season', s.id::text,
    jsonb_build_object('code', p_code, 'points', p_points));
end;
$$;

create or replace function fantasy.open_window(p_opens timestamptz, p_closes timestamptz)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare s fantasy.seasons; v_id uuid; r record;
begin
  perform fantasy.require_staff();
  s := fantasy.active_season();
  if p_opens is null or p_closes is null or p_closes <= greatest(p_opens, now()) then
    raise exception 'La chiusura deve essere futura e successiva all''apertura' using errcode = '22023';
  end if;
  if exists (select 1 from fantasy.windows w where w.season_id = s.id and w.opens_at < p_closes and p_opens < w.closes_at) then
    raise exception 'Esiste già una finestra di mercato in quel periodo' using errcode = '23505';
  end if;
  insert into fantasy.windows (season_id, opens_at, closes_at) values (s.id, p_opens, p_closes) returning id into v_id;
  for r in select user_id from fantasy.teams where season_id = s.id loop
    perform community.notify(r.user_id, 'match', 'Mercato Fantacalcio in programma',
      'Dal ' || to_char(p_opens at time zone 'Europe/Rome', 'DD/MM HH24:MI')
      || ' al ' || to_char(p_closes at time zone 'Europe/Rome', 'DD/MM HH24:MI'), v_id);
  end loop;
  return v_id;
end;
$$;

create or replace function fantasy.close_window(p_window uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  perform fantasy.require_staff();
  delete from fantasy.windows where id = p_window and opens_at > now();
  if not found then
    update fantasy.windows set closes_at = now() where id = p_window and closes_at > now();
    if not found then raise exception 'Finestra già chiusa' using errcode = 'P0002'; end if;
  end if;
end;
$$;

create or replace function fantasy.moderate_team(p_team uuid, p_hidden boolean)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  perform fantasy.require_staff();
  update fantasy.teams set hidden = p_hidden where id = p_team;
  if not found then raise exception 'Squadra non trovata' using errcode = 'P0002'; end if;
  perform security.log_event('fantasy.team_moderated', 'fantasy_team', p_team::text,
    jsonb_build_object('hidden', p_hidden));
end;
$$;

-- ---------- la propria squadra ----------
create or replace function fantasy.save_team(
  p_name text, p_module text, p_starters uuid[], p_bench uuid[], p_captain uuid, p_vice uuid
)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := fantasy.require_member();
  s fantasy.seasons := fantasy.active_season();
  t fantasy.teams;
  prev fantasy.lineup_versions;
  base fantasy.lineup_versions;
  w fantasy.windows;
  v_name text := btrim(coalesce(p_name, ''));
  v_bench uuid[] := coalesce(p_bench, '{}');
  v_all uuid[] := coalesce(p_starters, '{}') || coalesce(p_bench, '{}');
  v_prev uuid[] := '{}';
  v_new uuid[];
  v_lost integer := 0;
  v_prices jsonb;
  v_cost integer;
  v_shape integer[];
begin
  if char_length(v_name) not between 3 and 30 then
    raise exception 'Il nome della squadra deve avere da 3 a 30 caratteri' using errcode = '22023';
  end if;
  if not coalesce(p_module = any (fantasy.modules(s.format)), false) then
    raise exception 'Modulo non ammesso' using errcode = '22023';
  end if;
  if coalesce(cardinality(p_starters), 0) <> s.format then
    raise exception 'Servono % titolari', s.format using errcode = '22023';
  end if;
  if cardinality(v_bench) > s.bench_size then
    raise exception 'La panchina può avere al massimo % giocatori', s.bench_size using errcode = '22023';
  end if;
  if cardinality(v_all) <> (select count(distinct x) from unnest(v_all) x) then
    raise exception 'Un giocatore compare due volte' using errcode = '22023';
  end if;
  if p_captain is null or p_vice is null or p_captain = p_vice
     or not (p_captain = any (p_starters)) or not (p_vice = any (p_starters)) then
    raise exception 'Scegli capitano e vice, diversi, tra i titolari' using errcode = '22023';
  end if;

  -- blocco per utente: due salvataggi simultanei non aggirano i limiti
  perform pg_advisory_xact_lock(hashtextextended('fantasy:' || v_uid::text, 0));
  select * into t from fantasy.teams where season_id = s.id and user_id = v_uid;
  if t.id is not null then
    select * into prev from fantasy.lineup_versions where team_id = t.id order by saved_at desc, id desc limit 1;
    v_prev := coalesce(prev.starters || prev.bench, '{}');
  end if;
  v_new := array(select x from unnest(v_all) x where not (x = any (v_prev)));

  -- i nuovi acquisti devono essere in listino e disponibili
  if exists (select 1 from unnest(v_new) x where not fantasy.eligible(x)
             or not exists (select 1 from fantasy.listings l where l.season_id = s.id and l.player_id = x and l.available)) then
    raise exception 'Un giocatore scelto non è disponibile' using errcode = '22023';
  end if;
  -- chi ha lasciato il Fantacalcio non può restare in squadra
  if exists (select 1 from unnest(v_all) x where not fantasy.eligible(x)) then
    raise exception 'Sostituisci i giocatori che non partecipano più' using errcode = '22023';
  end if;

  -- ruoli coerenti con il modulo
  v_shape := string_to_array(p_module, '-')::integer[];
  if (select count(*) from football.players where id = any (p_starters) and role = 'GK') <> 1
     or (select count(*) from football.players where id = any (p_starters) and role = 'DEF') <> v_shape[1]
     or (select count(*) from football.players where id = any (p_starters) and role = 'MID') <> v_shape[2]
     or (select count(*) from football.players where id = any (p_starters) and role = 'FWD') <> v_shape[3] then
    raise exception 'I ruoli dei titolari non corrispondono al modulo %', p_module using errcode = '22023';
  end if;

  -- prezzo pagato: chi è già in squadra conserva il suo, i nuovi pagano il listino
  select jsonb_object_agg(x::text, coalesce((prev.prices ->> x::text)::integer, l.price))
    into v_prices
  from unnest(v_all) x
  left join fantasy.listings l on l.season_id = s.id and l.player_id = x;
  select sum(value::integer) into v_cost from jsonb_each_text(v_prices);
  if v_cost > s.budget then
    raise exception 'Budget superato: % crediti su %', v_cost, s.budget using errcode = '22023';
  end if;

  -- mercato: dopo la prima formazione i nuovi acquisti richiedono una finestra,
  -- salvo la sostituzione di chi non partecipa più
  if t.id is not null and cardinality(v_new) > 0 then
    v_lost := (select count(*) from unnest(v_prev) x where not fantasy.eligible(x));
    select * into w from fantasy.windows
      where season_id = s.id and now() >= opens_at and now() < closes_at;
    if w.id is null then
      if cardinality(v_new) > v_lost
         or exists (select 1 from unnest(v_prev) x where fantasy.eligible(x) and not (x = any (v_all))) then
        raise exception 'Il mercato è chiuso' using errcode = '42501';
      end if;
    else
      select * into base from fantasy.lineup_versions
        where team_id = t.id and saved_at < w.opens_at order by saved_at desc, id desc limit 1;
      if base.id is not null
         and (select count(*) from unnest(v_all) x where not (x = any (base.starters || base.bench)))
             - (select count(*) from unnest(base.starters || base.bench) x where not fantasy.eligible(x))
             > s.transfers_per_window then
        raise exception 'Hai finito i trasferimenti di questa finestra (%)', s.transfers_per_window using errcode = '42501';
      end if;
    end if;
  end if;

  begin
    if t.id is null then
      insert into fantasy.teams (season_id, user_id, name) values (s.id, v_uid, v_name) returning * into t;
    else
      update fantasy.teams set name = v_name where id = t.id;
    end if;
  exception when unique_violation then
    raise exception 'Questo nome è già usato da un''altra squadra' using errcode = '23505';
  end;
  insert into fantasy.lineup_versions (team_id, module, starters, bench, captain, vice, prices)
  values (t.id, p_module, p_starters, v_bench, p_captain, p_vice, v_prices);
end;
$$;

-- ---------- calcolo ----------
create or replace function fantasy.compute_match(p_season uuid, p_match uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  s fantasy.seasons;
  m football.matches;
  v_home boolean;
  v_gf integer;
  v_ga integer;
  v_played uuid[];
  v_mvp uuid[] := '{}';
  t record;
  v fantasy.lineup_versions;
  v_field uuid[];
  v_used uuid[];
  v_subs jsonb;
  v_x uuid;
  v_in uuid;
  v_lead uuid;
  v_total numeric(6,1);
  v_rows jsonb;
begin
  select * into s from fantasy.seasons where id = p_season;
  select * into m from football.matches where id = p_match;
  select h.is_cavour into v_home from football.teams h where h.id = m.home_team_id;
  v_gf := case when v_home then m.home_score else m.away_score end;
  v_ga := case when v_home then m.away_score else m.home_score end;
  v_played := array(select football.played_players(p_match));
  if now() > m.kickoff_at + interval '7 days' then
    v_mvp := array(
      with c as (select player_id, count(*) n from community.mvp_votes where match_id = p_match group by player_id)
      select player_id from c where n = (select max(n) from c));
  end if;

  delete from fantasy.player_scores where season_id = p_season and match_id = p_match;

  insert into fantasy.player_scores (season_id, match_id, player_id, played, points, breakdown)
  with pool as (
    select l.player_id as id, p.role, l.player_id = any (v_played) as played
    from fantasy.listings l join football.players p on p.id = l.player_id
    where l.season_id = p_season and fantasy.eligible(l.player_id)
  ),
  items as (
    select id, 'played' as code, 1 as n from pool where played
    union all
    select p.id, e.kind, count(*)::int from pool p
      join football.match_events e on e.match_id = p_match and e.player_id = p.id and e.kind <> 'substitution'
      group by p.id, e.kind
    union all
    select p.id, 'assist', count(*)::int from pool p
      join football.match_events e on e.match_id = p_match and e.related_player_id = p.id and e.kind = 'goal'
      group by p.id
    union all
    select id, case when v_gf > v_ga then 'win' else 'draw' end, 1 from pool where played and v_gf >= v_ga
    union all
    select id, 'clean_sheet', 1 from pool where played and v_ga = 0 and role in ('GK','DEF')
    union all
    select id, 'mvp', 1 from pool where id = any (v_mvp)
  ),
  valued as (
    select i.id, i.code, i.n, i.n * r.points as pts
    from items i join fantasy.rules r on r.season_id = p_season and r.code = i.code
    union all
    select p.id, 'adjustment', 1, a.points from pool p
      join fantasy.adjustments a on a.season_id = p_season and a.match_id = p_match and a.player_id = p.id
  )
  select p_season, p_match, p.id, p.played, coalesce(sum(v2.pts), 0)::smallint,
    coalesce(jsonb_agg(jsonb_build_object('code', v2.code, 'count', v2.n, 'points', v2.pts) order by v2.code)
      filter (where v2.code is not null), '[]'::jsonb)
  from pool p left join valued v2 on v2.id = p.id
  group by p.id, p.played;

  delete from fantasy.team_scores where season_id = p_season and match_id = p_match;
  for t in select id from fantasy.teams where season_id = p_season loop
    select * into v from fantasy.lineup_versions
      where team_id = t.id and saved_at <= m.kickoff_at order by saved_at desc, id desc limit 1;
    continue when v.id is null;
    v_field := '{}'; v_used := '{}'; v_subs := '[]'::jsonb;
    -- sostituzioni automatiche: stesso ruolo, nell'ordine della panchina
    foreach v_x in array v.starters loop
      if v_x = any (v_played) then
        v_field := v_field || v_x;
      else
        select b.id into v_in
        from unnest(v.bench) with ordinality as b(id, pos)
        join football.players pb on pb.id = b.id
        where b.id = any (v_played) and not (b.id = any (v_used))
          and pb.role = (select role from football.players where id = v_x)
        order by b.pos limit 1;
        if v_in is not null then
          v_field := v_field || v_in;
          v_used := v_used || v_in;
          v_subs := v_subs || jsonb_build_object('out', v_x, 'in', v_in);
        end if;
      end if;
    end loop;
    v_lead := case when v.captain = any (v_played) then v.captain when v.vice = any (v_played) then v.vice end;
    select coalesce(sum(ps.points * case when ps.player_id = v_lead then s.captain_multiplier else 1 end), 0),
           coalesce(jsonb_agg(jsonb_build_object('player_id', ps.player_id, 'points', ps.points,
             'leader', ps.player_id is not distinct from v_lead)), '[]'::jsonb)
      into v_total, v_rows
    from fantasy.player_scores ps
    where ps.season_id = p_season and ps.match_id = p_match and ps.player_id = any (v_field);
    insert into fantasy.team_scores (season_id, match_id, team_id, points, detail)
    values (p_season, p_match, t.id, v_total, jsonb_build_object('players', v_rows, 'substitutions', v_subs));
  end loop;
end;
$$;

create or replace function fantasy.validate_match(p_match uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  s fantasy.seasons;
  m football.matches;
  v_home boolean;
  v_gf integer;
  v_ga integer;
  v_first boolean;
  r record;
begin
  perform fantasy.require_staff();
  s := fantasy.active_season();
  select * into m from football.matches where id = p_match for update;
  if not found or m.status <> 'finished' or m.home_score is null then
    raise exception 'Si validano solo partite concluse con risultato' using errcode = '42501';
  end if;
  if not exists (select 1 from football.lineups where match_id = p_match and is_starter) then
    raise exception 'Registra prima la formazione della partita' using errcode = '42501';
  end if;
  select h.is_cavour into v_home from football.teams h where h.id = m.home_team_id;
  v_gf := case when v_home then m.home_score else m.away_score end;
  v_ga := case when v_home then m.away_score else m.home_score end;
  -- gli eventi non possono contraddire il risultato
  if (select count(*) from football.match_events where match_id = p_match and kind in ('goal','penalty_goal')) > v_gf
     or (select count(*) from football.match_events where match_id = p_match and kind = 'own_goal') > v_ga then
    raise exception 'I gol registrati superano il risultato: correggi gli eventi' using errcode = '22023';
  end if;
  v_first := not exists (select 1 from fantasy.validations where season_id = s.id and match_id = p_match);
  insert into fantasy.validations (season_id, match_id, validated_by)
  values (s.id, p_match, (select auth.uid()))
  on conflict (season_id, match_id) do update
    set validated_at = now(), validated_by = excluded.validated_by, needs_review = false;
  perform fantasy.compute_match(s.id, p_match);
  perform security.log_event('fantasy.match_validated', 'match', p_match::text, '{}'::jsonb);
  if v_first then
    for r in select user_id from fantasy.teams where season_id = s.id loop
      perform community.notify(r.user_id, 'match', 'Punteggi Fantacalcio pubblicati', community.match_label(p_match), p_match);
    end loop;
  end if;
end;
$$;

create or replace function fantasy.add_adjustment(p_match uuid, p_player uuid, p_points smallint, p_reason text)
returns void language plpgsql security definer set search_path = ''
as $$
declare s fantasy.seasons;
begin
  perform fantasy.require_staff();
  s := fantasy.active_season();
  if not exists (select 1 from fantasy.validations where season_id = s.id and match_id = p_match) then
    raise exception 'Valida prima la partita' using errcode = '42501';
  end if;
  if not exists (select 1 from fantasy.player_scores where season_id = s.id and match_id = p_match and player_id = p_player) then
    raise exception 'Il giocatore non è tra quelli valutati' using errcode = '22023';
  end if;
  if exists (select 1 from football.players where id = p_player and user_id = (select auth.uid())) then
    raise exception 'Non puoi correggere il tuo punteggio' using errcode = '42501';
  end if;
  insert into fantasy.adjustments (season_id, match_id, player_id, points, reason, created_by)
  values (s.id, p_match, p_player, p_points, btrim(p_reason), (select auth.uid()));
  perform fantasy.compute_match(s.id, p_match);
  perform security.log_event('fantasy.adjustment', 'match', p_match::text,
    jsonb_build_object('player', p_player, 'points', p_points));
end;
$$;

-- Se i dati di una partita validata cambiano, lo staff deve rivalidarla.
create or replace function fantasy.flag_review()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare v_match uuid;
begin
  if tg_table_name = 'matches' then v_match := new.id;
  elsif tg_op = 'DELETE' then v_match := old.match_id;
  else v_match := new.match_id; end if;
  update fantasy.validations set needs_review = true where match_id = v_match;
  return null;
end;
$$;
create trigger events_review after insert or delete or update on football.match_events
  for each row execute function fantasy.flag_review();
create trigger lineups_review after insert or delete or update on football.lineups
  for each row execute function fantasy.flag_review();
create trigger matches_review after update of status, home_score, away_score on football.matches
  for each row when (old.status is distinct from new.status
    or old.home_score is distinct from new.home_score or old.away_score is distinct from new.away_score)
  execute function fantasy.flag_review();

-- ---------- eliminazione e scollegamento ----------
create or replace function fantasy.on_account_closed()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  delete from fantasy.teams where user_id = new.id;
  delete from community.event_reactions where user_id = new.id;
  return null;
end;
$$;
create trigger profiles_fantasy_cleanup after update of account_status on core.profiles
  for each row when (new.account_status::text = 'deleted') execute function fantasy.on_account_closed();

create or replace function fantasy.on_player_unlinked()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  new.fantasy_opt_in_at := null;
  return new;
end;
$$;
create trigger players_fantasy_unlink before update of user_id on football.players
  for each row when (old.user_id is distinct from new.user_id)
  execute function fantasy.on_player_unlinked();

-- ---------- letture ----------
create or replace function fantasy.player_label(p_player uuid)
returns text language sql stable security definer set search_path = ''
as $$
  select case when fantasy.eligible(p_player) then football.public_label(p_player) else 'Non partecipa più' end;
$$;

create or replace function fantasy.state()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_staff boolean := core.is_staff();
  s fantasy.seasons;
  t fantasy.teams;
  v fantasy.lineup_versions;
  base fantasy.lineup_versions;
  w fantasy.windows;
  v_used integer := 0;
  me football.players;
begin
  if v_uid is null or not exists (select 1 from core.profiles where id = v_uid and account_status = 'active') then
    raise exception 'Accesso richiesto' using errcode = '42501';
  end if;
  select * into me from football.players where user_id = v_uid;
  select * into s from fantasy.seasons where is_active;
  if not found then
    return jsonb_build_object('season', null, 'can_manage', v_staff,
      'player', case when me.id is null then null else jsonb_build_object('opted_in', me.fantasy_opt_in_at is not null) end);
  end if;
  select * into t from fantasy.teams where season_id = s.id and user_id = v_uid;
  select * into w from fantasy.windows where season_id = s.id and closes_at > now() order by opens_at limit 1;
  if t.id is not null then
    select * into v from fantasy.lineup_versions where team_id = t.id order by saved_at desc, id desc limit 1;
    if w.id is not null and now() >= w.opens_at then
      select * into base from fantasy.lineup_versions
        where team_id = t.id and saved_at < w.opens_at order by saved_at desc, id desc limit 1;
      if base.id is not null then
        v_used := greatest(0,
          (select count(*) from unnest(v.starters || v.bench) x where not (x = any (base.starters || base.bench)))
          - (select count(*) from unnest(base.starters || base.bench) x where not fantasy.eligible(x)))::int;
      end if;
    end if;
  end if;
  return jsonb_build_object(
    'season', jsonb_build_object('id', s.id, 'name', s.name, 'format', s.format, 'bench_size', s.bench_size,
      'budget', s.budget, 'captain_multiplier', s.captain_multiplier, 'transfers_per_window', s.transfers_per_window,
      'modules', to_jsonb(fantasy.modules(s.format))),
    'rules', (select coalesce(jsonb_object_agg(code, points), '{}'::jsonb) from fantasy.rules where season_id = s.id),
    'pool', (select coalesce(jsonb_agg(jsonb_build_object(
        'player_id', p.id, 'name', football.public_label(p.id), 'number', p.shirt_number, 'role', p.role,
        'price', l.price, 'available', l.available, 'note', l.note,
        'points', (select coalesce(sum(ps.points), 0) from fantasy.player_scores ps
                   where ps.season_id = s.id and ps.player_id = p.id)
      ) order by p.role, l.price desc, p.shirt_number), '[]'::jsonb)
      from fantasy.listings l join football.players p on p.id = l.player_id
      where l.season_id = s.id and fantasy.eligible(p.id)),
    'team', case when t.id is null then null else jsonb_build_object(
      'name', t.name, 'hidden', t.hidden, 'module', v.module, 'starters', to_jsonb(v.starters),
      'bench', to_jsonb(v.bench), 'captain', v.captain, 'vice', v.vice, 'prices', v.prices,
      'gone', (select coalesce(jsonb_agg(x), '[]'::jsonb) from unnest(v.starters || v.bench) x where not fantasy.eligible(x))
    ) end,
    'window', case when w.id is null then null else jsonb_build_object(
      'id', w.id, 'opens_at', w.opens_at, 'closes_at', w.closes_at, 'open', now() >= w.opens_at, 'used', v_used) end,
    'deadline', (select min(m.kickoff_at) from football.matches m
                 where m.kickoff_at > now() and m.status in ('scheduled','predictions_open')),
    'player', case when me.id is null then null else jsonb_build_object('opted_in', me.fantasy_opt_in_at is not null) end,
    'can_manage', v_staff
  );
end;
$$;

create or replace function fantasy.standings()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid()); v_staff boolean := core.is_staff(); s fantasy.seasons;
begin
  if v_uid is null or not exists (select 1 from core.profiles where id = v_uid and account_status = 'active') then
    raise exception 'Accesso richiesto' using errcode = '42501';
  end if;
  select * into s from fantasy.seasons where is_active;
  if not found then return jsonb_build_object('teams', '[]'::jsonb, 'players', '[]'::jsonb, 'history', '[]'::jsonb); end if;
  return jsonb_build_object(
    'teams', (select coalesce(jsonb_agg(row_to_json(x) order by x.rank, x.name), '[]'::jsonb) from (
        select t.id as team_id,
          case when t.hidden and t.user_id <> v_uid then 'Squadra nascosta' else t.name end as name,
          pr.nickname, t.hidden, t.user_id = v_uid as mine,
          coalesce(sum(ts.points), 0) as points, count(ts.match_id) as rounds,
          rank() over (order by coalesce(sum(ts.points), 0) desc) as rank
        from fantasy.teams t
        join core.profiles pr on pr.id = t.user_id and pr.account_status = 'active'
        left join fantasy.team_scores ts on ts.team_id = t.id
        where t.season_id = s.id and (not t.hidden or v_staff or t.user_id = v_uid)
        group by t.id, pr.nickname
        order by points desc limit 200) x),
    'players', (select coalesce(jsonb_agg(row_to_json(x) order by x.points desc, x.name), '[]'::jsonb) from (
        select ps.player_id, football.public_label(ps.player_id) as name,
          sum(ps.points)::int as points, count(*) filter (where ps.played) as appearances
        from fantasy.player_scores ps
        where ps.season_id = s.id and fantasy.eligible(ps.player_id)
        group by ps.player_id) x),
    'history', (select coalesce(jsonb_agg(jsonb_build_object(
        'match_id', ts.match_id, 'label', community.match_label(ts.match_id), 'points', ts.points,
        'review', va.needs_review,
        'players', (select coalesce(jsonb_agg(jsonb_build_object(
              'name', fantasy.player_label((d ->> 'player_id')::uuid), 'points', (d ->> 'points')::int,
              'leader', (d ->> 'leader')::boolean,
              'breakdown', (select ps.breakdown from fantasy.player_scores ps
                  where ps.season_id = s.id and ps.match_id = ts.match_id and ps.player_id = (d ->> 'player_id')::uuid
                    and fantasy.eligible(ps.player_id)))), '[]'::jsonb)
            from jsonb_array_elements(ts.detail -> 'players') d),
        'substitutions', (select coalesce(jsonb_agg(jsonb_build_object(
              'out', fantasy.player_label((d ->> 'out')::uuid), 'in', fantasy.player_label((d ->> 'in')::uuid))), '[]'::jsonb)
            from jsonb_array_elements(ts.detail -> 'substitutions') d)
      ) order by m.kickoff_at desc), '[]'::jsonb)
      from fantasy.team_scores ts
      join fantasy.teams t on t.id = ts.team_id and t.user_id = v_uid
      join fantasy.validations va on va.season_id = ts.season_id and va.match_id = ts.match_id
      join football.matches m on m.id = ts.match_id
      where ts.season_id = s.id)
  );
end;
$$;

-- Pannello staff: calciatori ammissibili, partite da validare, finestre.
create or replace function fantasy.staff_overview()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare s fantasy.seasons;
begin
  perform fantasy.require_staff();
  select * into s from fantasy.seasons where is_active;
  return jsonb_build_object(
    'candidates', (select coalesce(jsonb_agg(jsonb_build_object(
        'player_id', p.id, 'name', football.public_label(p.id), 'role', p.role, 'number', p.shirt_number,
        'price', l.price, 'available', l.available, 'note', l.note) order by p.shirt_number), '[]'::jsonb)
      from football.players p
      left join fantasy.listings l on l.season_id = s.id and l.player_id = p.id
      where fantasy.eligible(p.id)),
    'matches', (select coalesce(jsonb_agg(jsonb_build_object(
        'match_id', m.id, 'label', community.match_label(m.id), 'kickoff_at', m.kickoff_at,
        'validated_at', va.validated_at, 'needs_review', coalesce(va.needs_review, false),
        'mvp_open', now() <= m.kickoff_at + interval '7 days') order by m.kickoff_at desc), '[]'::jsonb)
      from football.matches m
      left join fantasy.validations va on va.season_id = s.id and va.match_id = m.id
      where m.status = 'finished' and s.id is not null and m.kickoff_at >= s.created_at - interval '1 day'),
    'windows', (select coalesce(jsonb_agg(jsonb_build_object('id', w.id, 'opens_at', w.opens_at, 'closes_at', w.closes_at)
        order by w.opens_at desc), '[]'::jsonb) from fantasy.windows w where w.season_id = s.id)
  );
end;
$$;

-- ---------- wrapper pubblici ----------
create or replace function public.fantasy_state() returns jsonb language sql stable set search_path = ''
as $$ select fantasy.state(); $$;
create or replace function public.fantasy_standings() returns jsonb language sql stable set search_path = ''
as $$ select fantasy.standings(); $$;
create or replace function public.fantasy_staff_overview() returns jsonb language sql stable set search_path = ''
as $$ select fantasy.staff_overview(); $$;
create or replace function public.fantasy_set_opt_in(p_on boolean, p_document text) returns void language sql set search_path = ''
as $$ select fantasy.set_opt_in(p_on, p_document); $$;
create or replace function public.fantasy_save_team(p_name text, p_module text, p_starters uuid[], p_bench uuid[], p_captain uuid, p_vice uuid)
returns void language sql set search_path = ''
as $$ select fantasy.save_team(p_name, p_module, p_starters, p_bench, p_captain, p_vice); $$;
create or replace function public.fantasy_create_season(p_name text, p_format smallint, p_bench smallint, p_budget smallint, p_multiplier numeric, p_transfers smallint)
returns uuid language sql set search_path = ''
as $$ select fantasy.create_season(p_name, p_format, p_bench, p_budget, p_multiplier, p_transfers); $$;
create or replace function public.fantasy_set_listing(p_player uuid, p_price smallint, p_available boolean, p_note text)
returns void language sql set search_path = ''
as $$ select fantasy.set_listing(p_player, p_price, p_available, p_note); $$;
create or replace function public.fantasy_set_rule(p_code text, p_points smallint) returns void language sql set search_path = ''
as $$ select fantasy.set_rule(p_code, p_points); $$;
create or replace function public.fantasy_open_window(p_opens timestamptz, p_closes timestamptz) returns uuid language sql set search_path = ''
as $$ select fantasy.open_window(p_opens, p_closes); $$;
create or replace function public.fantasy_close_window(p_window uuid) returns void language sql set search_path = ''
as $$ select fantasy.close_window(p_window); $$;
create or replace function public.fantasy_validate_match(p_match uuid) returns void language sql set search_path = ''
as $$ select fantasy.validate_match(p_match); $$;
create or replace function public.fantasy_add_adjustment(p_match uuid, p_player uuid, p_points smallint, p_reason text)
returns void language sql set search_path = ''
as $$ select fantasy.add_adjustment(p_match, p_player, p_points, p_reason); $$;
create or replace function public.fantasy_moderate_team(p_team uuid, p_hidden boolean) returns void language sql set search_path = ''
as $$ select fantasy.moderate_team(p_team, p_hidden); $$;

grant usage on schema fantasy to authenticated;
revoke all on all functions in schema fantasy from public, anon, authenticated;
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig from pg_proc p
    where (p.pronamespace::regnamespace::text = 'fantasy'
           and p.proname in ('state','standings','staff_overview','set_opt_in','save_team','create_season','set_listing',
             'set_rule','open_window','close_window','validate_match','add_adjustment','moderate_team'))
       or (p.pronamespace::regnamespace::text = 'public' and p.proname like 'fantasy\_%')
  loop
    execute format('revoke execute on function %s from public, anon', r.sig);
    execute format('grant execute on function %s to authenticated', r.sig);
  end loop;
end $$;
