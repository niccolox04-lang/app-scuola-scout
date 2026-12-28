-- CAV-Scacchi · 0001 · Accesso, profili, punteggi, attività
-- Le tabelle stanno nello schema privato "chess": il browser usa solo le funzioni in "public".

create schema if not exists chess;
revoke all on schema chess from public;

-- ------------------------------------------------------------------
-- Dominio istituzionale: vale per ogni modo di creare o cambiare email
-- ------------------------------------------------------------------
create or replace function chess.is_school_email(p_email text)
returns boolean language sql immutable set search_path = '' as $$
  select p_email is not null
     and p_email !~ '\s'
     and length(p_email) - length(replace(p_email, '@', '')) = 1
     and position('@' in p_email) > 1
     and lower(split_part(p_email, '@', 2)) = 'lcavour.it';
$$;

create or replace function chess.guard_email()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not chess.is_school_email(new.email) then
    raise exception 'Usa la tua email istituzionale @lcavour.it' using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists cav_guard_email on auth.users;
create trigger cav_guard_email before insert or update of email on auth.users
  for each row execute function chess.guard_email();

-- ------------------------------------------------------------------
-- Tabelle di base
-- ------------------------------------------------------------------
create table chess.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  nickname      text check (nickname ~ '^[A-Za-z0-9_]{3,18}$'),
  class_year    smallint check (class_year between 1 and 5),
  class_section text check (class_section ~ '^[A-H]$'),
  is_staff      boolean not null default false,          -- personale: nessuna classe
  avatar_piece  text not null default 'p' check (avatar_piece in ('p','n','b','r','q','k')),
  avatar_color  text not null default 'indaco' check (avatar_color in ('indaco','viola','rosa','menta','cielo','corallo')),
  daily_goal    smallint not null default 40 check (daily_goal in (20,40,60,100)),
  start_world   smallint not null default 2 check (start_world between 2 and 8),
  in_rankings   boolean not null default true,
  role          text not null default 'student' check (role in ('student','admin')),
  status        text not null default 'active' check (status in ('active','suspended')),
  streak        integer not null default 0,
  streak_best   integer not null default 0,
  streak_day    date,
  freezes       smallint not null default 1 check (freezes between 0 and 2),
  xp_total      integer not null default 0,
  privacy_accepted_at timestamptz,
  created_at    timestamptz not null default now(),
  last_seen_at  timestamptz not null default now()
);
create unique index profiles_nickname_key on chess.profiles (lower(nickname));
create index profiles_seen_idx on chess.profiles (last_seen_at);

create table chess.ratings (
  user_id  uuid not null references chess.profiles (id) on delete cascade,
  category text not null check (category in ('lampo','rapida','giorni','tattiche')),
  rating   integer not null default 1000 check (rating between 100 and 3500),
  games    integer not null default 0,
  wins     integer not null default 0,
  draws    integer not null default 0,
  losses   integer not null default 0,
  peak     integer not null default 1000,
  primary key (user_id, category)
);
create index ratings_rank_idx on chess.ratings (category, rating desc);

create table chess.activity (
  user_id  uuid not null references chess.profiles (id) on delete cascade,
  day      date not null,
  xp       integer not null default 0,
  lessons  integer not null default 0,
  puzzles  integer not null default 0,
  games    integer not null default 0,
  wins     integer not null default 0,
  reviews  integer not null default 0,
  daily    boolean not null default false,
  missions jsonb not null default '[]',                  -- codici delle missioni completate
  xp_kind  jsonb not null default '{}',                  -- xp per tipo, per i tetti giornalieri
  primary key (user_id, day)
);
create index activity_day_idx on chess.activity (day);

create table chess.badges (
  user_id uuid not null references chess.profiles (id) on delete cascade,
  badge   text not null,
  at      timestamptz not null default now(),
  primary key (user_id, badge)
);

create or replace function chess.new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into chess.profiles (id) values (new.id);
  insert into chess.ratings (user_id, category)
    select new.id, c from unnest(array['lampo','rapida','giorni','tattiche']) c;
  return new;
end $$;
drop trigger if exists cav_new_user on auth.users;
create trigger cav_new_user after insert on auth.users
  for each row execute function chess.new_user();

-- ------------------------------------------------------------------
-- Aiuti interni
-- ------------------------------------------------------------------
create or replace function chess.today() returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'Europe/Rome')::date $$;

-- Utente collegato, con email di scuola confermata e non sospeso
create or replace function chess.uid() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v uuid := auth.uid(); s text;
begin
  if v is null then raise exception 'Devi accedere' using errcode = '42501'; end if;
  select p.status into s from chess.profiles p join auth.users u on u.id = p.id
   where p.id = v and u.email_confirmed_at is not null and chess.is_school_email(u.email);
  if s is null then raise exception 'Conferma prima la tua email @lcavour.it' using errcode = '42501'; end if;
  if s <> 'active' then raise exception 'Il tuo account è sospeso. Parlane con chi gestisce l''app.' using errcode = '42501'; end if;
  return v;
end $$;

-- Come sopra, ma con il profilo completo (nickname scelto)
create or replace function chess.player() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v uuid := chess.uid();
begin
  if not exists (select 1 from chess.profiles where id = v and nickname is not null) then
    raise exception 'Completa prima il tuo profilo' using errcode = 'P0001';
  end if;
  return v;
end $$;

-- Segnale in tempo reale al singolo utente. Se il servizio non c'è, l'app ricontrolla da sola.
create or replace function chess.signal(p_user uuid, p_event text, p_payload jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_user is null then return; end if;
  perform realtime.send(p_payload, p_event, 'user:' || p_user::text, true);
exception when others then null;
end $$;

-- Scheda breve di un giocatore, usata ovunque
create or replace function chess.card(p_user uuid, p_category text default 'rapida')
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when p.id is null then jsonb_build_object('nickname', null) else jsonb_build_object(
    'id', p.id, 'nickname', p.nickname, 'piece', p.avatar_piece, 'color', p.avatar_color,
    'class', case when p.is_staff then 'Personale' when p.class_year is null then null else p.class_year || p.class_section end,
    'rating', r.rating, 'online', p.last_seen_at > now() - interval '2 minutes') end
  from (select 1) x
  left join chess.profiles p on p.id = p_user
  left join chess.ratings r on r.user_id = p.id and r.category = p_category;
$$;

-- ------------------------------------------------------------------
-- Missioni del giorno: tre, uguali per tutti, scelte dalla data
-- ------------------------------------------------------------------
create or replace function chess.missions(p_day date)
returns table (code text, goal integer, field text, xp integer)
language sql immutable set search_path = '' as $$
  with pool(code, goal, field, xp, grp) as (values
    ('lezioni-1', 1, 'lessons', 10, 1), ('lezioni-2', 2, 'lessons', 15, 1), ('lezioni-3', 3, 'lessons', 20, 1),
    ('tattiche-5', 5, 'puzzles', 10, 2), ('tattiche-10', 10, 'puzzles', 15, 2), ('tattiche-15', 15, 'puzzles', 20, 2),
    ('partita-1', 1, 'games', 10, 3), ('vittoria-1', 1, 'wins', 20, 3), ('ripasso-3', 3, 'reviews', 10, 3), ('xp-60', 60, 'xp', 15, 3))
  select distinct on (grp) code, goal, field, xp from pool
  order by grp, md5(p_day::text || code);
$$;

create or replace function chess.award(p_user uuid, p_badge text)
returns void language sql security definer set search_path = '' as $$
  insert into chess.badges (user_id, badge) values (p_user, p_badge) on conflict do nothing;
$$;

-- Unico punto in cui si guadagnano punti: tetto giornaliero per tipo, serie, missioni, traguardi
create or replace function chess.add_xp(p_user uuid, p_kind text, p_amount integer, p_cap integer, p_count jsonb default '{}')
returns integer language plpgsql security definer set search_path = '' as $$
declare
  d date := chess.today(); a chess.activity; p chess.profiles; m record;
  had integer; got integer; val integer; missed integer; extra integer := 0; n_done integer;
begin
  insert into chess.activity (user_id, day) values (p_user, d) on conflict do nothing;
  select * into a from chess.activity where user_id = p_user and day = d for update;
  had := coalesce((a.xp_kind ->> p_kind)::integer, 0);
  got := greatest(0, least(p_amount, p_cap - had));

  update chess.activity set
    xp = xp + got,
    xp_kind = xp_kind || jsonb_build_object(p_kind, had + got),
    lessons = lessons + coalesce((p_count ->> 'lessons')::integer, 0),
    puzzles = puzzles + coalesce((p_count ->> 'puzzles')::integer, 0),
    games   = games   + coalesce((p_count ->> 'games')::integer, 0),
    wins    = wins    + coalesce((p_count ->> 'wins')::integer, 0),
    reviews = reviews + coalesce((p_count ->> 'reviews')::integer, 0),
    daily   = daily or coalesce((p_count ->> 'daily')::boolean, false)
  where user_id = p_user and day = d returning * into a;

  for m in select * from chess.missions(d) loop
    val := case m.field when 'lessons' then a.lessons when 'puzzles' then a.puzzles when 'games' then a.games
                        when 'wins' then a.wins when 'reviews' then a.reviews else a.xp end;
    if val >= m.goal and not a.missions ? m.code then
      extra := extra + m.xp;
      update chess.activity set missions = missions || to_jsonb(m.code), xp = xp + m.xp
       where user_id = p_user and day = d returning * into a;
    end if;
  end loop;
  n_done := jsonb_array_length(a.missions);
  if n_done >= 3 then perform chess.award(p_user, 'giornata-piena'); end if;

  select * into p from chess.profiles where id = p_user for update;
  if got + extra > 0 and p.streak_day is distinct from d then
    missed := case when p.streak_day is null then 999 else d - p.streak_day - 1 end;
    if missed = 0 then p.streak := p.streak + 1;
    elsif missed <= p.freezes then p.freezes := p.freezes - missed; p.streak := p.streak + 1;
    else p.streak := 1; end if;
    if p.streak % 7 = 0 then p.freezes := least(2, p.freezes + 1); end if;
    p.streak_day := d;
    if p.streak >= 3 then perform chess.award(p_user, 'serie-3'); end if;
    if p.streak >= 7 then perform chess.award(p_user, 'serie-7'); end if;
    if p.streak >= 30 then perform chess.award(p_user, 'serie-30'); end if;
  end if;
  update chess.profiles set streak = p.streak, freezes = p.freezes, streak_day = p.streak_day,
    streak_best = greatest(streak_best, p.streak), xp_total = xp_total + got + extra
  where id = p_user;
  return got + extra;
end $$;

-- ------------------------------------------------------------------
-- Funzioni pubbliche: profilo
-- ------------------------------------------------------------------
create or replace function public.me()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v uuid := chess.uid(); p chess.profiles; a chess.activity; d date := chess.today();
begin
  update chess.profiles set last_seen_at = now() where id = v returning * into p;
  select * into a from chess.activity where user_id = v and day = d;
  return jsonb_build_object(
    'id', p.id, 'nickname', p.nickname, 'year', p.class_year, 'section', p.class_section, 'staff', p.is_staff,
    'piece', p.avatar_piece, 'color', p.avatar_color, 'goal', p.daily_goal, 'startWorld', p.start_world,
    'inRankings', p.in_rankings, 'admin', p.role = 'admin', 'xp', p.xp_total,
    'streak', case when p.streak_day >= d - 1 - p.freezes then p.streak else 0 end,
    'streakToday', p.streak_day is not distinct from d, 'streakBest', p.streak_best, 'freezes', p.freezes,
    'ratings', (select jsonb_object_agg(category, jsonb_build_object('rating', rating, 'games', games, 'wins', wins, 'draws', draws, 'losses', losses, 'peak', peak))
                  from chess.ratings where user_id = v),
    'today', jsonb_build_object('xp', coalesce(a.xp, 0), 'daily', coalesce(a.daily, false)),
    'missions', (select jsonb_agg(jsonb_build_object('code', m.code, 'goal', m.goal, 'xp', m.xp,
        'done', coalesce(a.missions ? m.code, false),
        'value', least(m.goal, coalesce(case m.field when 'lessons' then a.lessons when 'puzzles' then a.puzzles when 'games' then a.games
                      when 'wins' then a.wins when 'reviews' then a.reviews else a.xp end, 0)))) from chess.missions(d) m),
    'week', (select jsonb_agg(jsonb_build_object('day', g::date, 'xp', coalesce(x.xp, 0)) order by g)
               from generate_series(d - 6, d, interval '1 day') g left join chess.activity x on x.user_id = v and x.day = g::date),
    'badges', (select coalesce(jsonb_agg(badge order by at), '[]') from chess.badges where user_id = v));
end $$;

create or replace function public.nickname_available(p_nickname text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform chess.uid();
  return p_nickname ~ '^[A-Za-z0-9_]{3,18}$'
     and lower(p_nickname) !~ '(admin|cavour|preside|moderator|camillo|merd|cazz|stronz|puttan|troi|froci|negr|nazi|hitler|duce|fuck|shit|porn|sess|coglion|bastard)'
     and not exists (select 1 from chess.profiles where lower(nickname) = lower(p_nickname) and id <> auth.uid());
end $$;

create or replace function public.save_profile(
  p_nickname text, p_year smallint, p_section text, p_staff boolean, p_piece text, p_color text,
  p_goal smallint, p_start_world smallint, p_in_rankings boolean, p_accept_privacy boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v uuid := chess.uid(); cur chess.profiles;
begin
  select * into cur from chess.profiles where id = v for update;
  if cur.nickname is distinct from p_nickname and not public.nickname_available(p_nickname) then
    raise exception 'Questo nickname non si può usare. Scegline un altro.' using errcode = 'P0001';
  end if;
  if not p_staff and (p_year is null or p_section is null) then
    raise exception 'Scegli la tua classe' using errcode = 'P0001';
  end if;
  if cur.privacy_accepted_at is null and p_accept_privacy is not true then
    raise exception 'Leggi e accetta l''informativa sulla privacy' using errcode = 'P0001';
  end if;
  update chess.profiles set
    nickname = p_nickname, is_staff = p_staff,
    class_year = case when p_staff then null else p_year end,
    class_section = case when p_staff then null else p_section end,
    avatar_piece = p_piece, avatar_color = p_color, daily_goal = p_goal,
    -- la partenza si sceglie una volta: dopo si avanza con gli esami
    start_world = case when cur.nickname is null then p_start_world else start_world end,
    in_rankings = p_in_rankings,
    privacy_accepted_at = coalesce(privacy_accepted_at, now())
  where id = v;
  return public.me();
exception
  when unique_violation then raise exception 'Questo nickname è già preso' using errcode = 'P0001';
  when check_violation then raise exception 'Controlla i dati inseriti' using errcode = 'P0001';
end $$;
