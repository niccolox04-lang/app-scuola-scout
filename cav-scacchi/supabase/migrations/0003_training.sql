-- CAV-Scacchi · 0003 · Percorso, tattiche, ripasso, partite contro il motore, allenatore IA

create table chess.lessons (
  user_id uuid not null references chess.profiles (id) on delete cascade,
  lesson text not null check (lesson ~ '^t[2-8]-[a-z0-9-]{2,30}$'),
  level smallint not null default 0 check (level between 0 and 3),      -- 0: mai superata
  best smallint not null default 0 check (best between 0 and 100),       -- precisione migliore
  times integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, lesson)
);

create table chess.puzzle_log (
  user_id uuid not null references chess.profiles (id) on delete cascade,
  puzzle text not null, theme text not null, ok boolean not null, at timestamptz not null default now(),
  primary key (user_id, puzzle)
);
create index puzzle_log_theme_idx on chess.puzzle_log (user_id, theme);

create table chess.records (
  user_id uuid not null references chess.profiles (id) on delete cascade,
  mode text not null check (mode in ('assalto','sopravvivenza','coordinate')),
  best integer not null default 0 check (best between 0 and 200), week_best integer not null default 0, week date not null, at timestamptz not null default now(),
  primary key (user_id, mode)
);

-- Ripasso a distanza di giorni degli errori fatti in partita e negli esercizi
create table chess.reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references chess.profiles (id) on delete cascade,
  fen text not null check (length(fen) between 15 and 100),
  solutions text[] not null check (cardinality(solutions) between 1 and 6),
  line text[] not null default '{}' check (cardinality(line) <= 12),
  played text check (length(played) <= 10),
  theme text not null default 'partita' check (theme ~ '^[a-z0-9-]{2,30}$'),
  box smallint not null default 0 check (box between 0 and 5),
  due_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (user_id, fen)
);
create index reviews_due_idx on chess.reviews (user_id, due_at) where box < 5;

create table chess.solo_games (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references chess.profiles (id) on delete cascade,
  opponent text not null check (opponent ~ '^[a-z0-9-]{2,30}$'),
  color text not null check (color in ('w','b')),
  fen_start text not null check (length(fen_start) between 15 and 100),
  moves text[] not null check (cardinality(moves) between 1 and 600),
  result text not null check (result in ('1-0','0-1','1/2-1/2')),
  outcome text not null check (outcome in ('win','loss','draw')),
  at timestamptz not null default now()
);
create index solo_games_user_idx on chess.solo_games (user_id, at desc);

create table chess.ai_usage (
  user_id uuid not null references chess.profiles (id) on delete cascade,
  day date not null, used integer not null default 0,
  primary key (user_id, day)
);

create or replace function public.path_state()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v uuid := chess.player();
begin
  return (select coalesce(jsonb_object_agg(lesson, jsonb_build_object('level', level, 'best', best)), '{}') from chess.lessons where user_id = v);
end $$;

-- Lezione finita. I punti pieni valgono solo la prima volta per ciascun livello.
create or replace function public.complete_lesson(p_lesson text, p_level smallint, p_accuracy smallint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v uuid := chess.player(); l chess.lessons; first boolean; xp integer; n integer; had integer; w text := substr(p_lesson, 2, 1);
begin
  if p_level not between 1 and 3 or p_accuracy not between 0 and 100 or p_lesson !~ '^t[2-8]-[a-z0-9-]{2,30}$' then
    raise exception 'Lezione non valida' using errcode = 'P0001'; end if;
  if (select count(*) from chess.lessons where user_id = v) > 120 then raise exception 'Lezione non valida' using errcode = 'P0001'; end if;
  insert into chess.lessons (user_id, lesson) values (v, p_lesson) on conflict do nothing;
  select * into l from chess.lessons where user_id = v and lesson = p_lesson for update;
  if p_level > l.level + 1 then raise exception 'Completa prima il livello precedente' using errcode = 'P0001'; end if;
  first := p_level > l.level;
  update chess.lessons set level = greatest(level, p_level), best = greatest(best, p_accuracy), times = times + 1, updated_at = now()
    where user_id = v and lesson = p_lesson;
  had := (select count(*) from chess.badges where user_id = v);
  xp := chess.add_xp(v, 'lezioni', case when first then 10 + 5 * p_level else 5 end + case when p_accuracy = 100 then 5 else 0 end, 400, '{"lessons": 1}');
  select count(*) into n from chess.lessons where user_id = v and level > 0;
  perform chess.award(v, 'primo-passo');
  if n >= 10 then perform chess.award(v, 'dieci-lezioni'); end if;
  if n >= 40 then perform chess.award(v, 'quaranta-lezioni'); end if;
  if p_lesson like '%-esame' then
    perform chess.award(v, 'traversa-' || w);
    -- superare l'esame apre il mondo successivo, anche saltando le lezioni
    update chess.profiles set start_world = greatest(start_world, least(8, w::smallint + 1)) where id = v;
  end if;
  return jsonb_build_object('xp', xp, 'first', first, 'badges',
    (select coalesce(jsonb_agg(badge), '[]') from (select badge from chess.badges where user_id = v order by at desc limit greatest(0, (select count(*) from chess.badges where user_id = v) - had)) b));
end $$;

-- Tattica svolta: aggiorna il punteggio tattico (solo la prima volta che si vede l'esercizio)
create or replace function public.record_puzzle(p_puzzle text, p_theme text, p_rating integer, p_ok boolean, p_daily boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v uuid := chess.player(); r chess.ratings; e numeric; d integer := 0; fresh boolean; xp integer; n integer; done boolean;
begin
  if p_puzzle !~ '^[A-Za-z0-9]{5}$' or p_theme !~ '^[a-z0-9-]{2,30}$' or p_rating not between 300 and 3200 then
    raise exception 'Esercizio non valido' using errcode = 'P0001'; end if;
  insert into chess.puzzle_log (user_id, puzzle, theme, ok) values (v, p_puzzle, p_theme, p_ok) on conflict do nothing;
  fresh := found;
  if not fresh and p_ok then update chess.puzzle_log set ok = true, at = now() where user_id = v and puzzle = p_puzzle; end if;
  select * into r from chess.ratings where user_id = v and category = 'tattiche' for update;
  if fresh then
    e := 1 / (1 + power(10::numeric, (p_rating - r.rating) / 400.0));
    d := round((case when r.games < 30 then 40 else 16 end) * (p_ok::integer - e));
    update chess.ratings set rating = greatest(300, least(3000, rating + d)), peak = greatest(peak, rating + d), games = games + 1,
      wins = wins + p_ok::integer, losses = losses + (not p_ok)::integer where user_id = v and category = 'tattiche' returning * into r;
  end if;
  select daily into done from chess.activity where user_id = v and day = chess.today();
  xp := case when p_ok and p_daily and not coalesce(done, false) then chess.add_xp(v, 'giorno', 15, 15, '{"puzzles": 1, "daily": true}')
             when p_ok then chess.add_xp(v, 'tattiche', case when fresh then 3 else 1 end, 150, '{"puzzles": 1}') else 0 end;
  select count(*) into n from chess.puzzle_log where user_id = v and ok;
  if n >= 100 then perform chess.award(v, 'cento-tattiche'); end if;
  if n >= 500 then perform chess.award(v, 'cinquecento-tattiche'); end if;
  return jsonb_build_object('rating', r.rating, 'delta', d, 'xp', xp);
end $$;

create or replace function public.puzzle_stats()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v uuid := chess.player();
begin
  return jsonb_build_object(
    'themes', (select coalesce(jsonb_object_agg(theme, jsonb_build_object('n', n, 'ok', ok)), '{}') from
                 (select theme, count(*) n, count(*) filter (where ok) ok from chess.puzzle_log where user_id = v group by theme) t),
    'seen', (select coalesce(jsonb_agg(puzzle), '[]') from (select puzzle from chess.puzzle_log where user_id = v order by at desc limit 1500) s),
    'records', (select coalesce(jsonb_object_agg(mode, best), '{}') from chess.records where user_id = v));
end $$;

create or replace function public.save_record(p_mode text, p_score integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v uuid := chess.player(); w date := date_trunc('week', chess.today())::date; old integer; xp integer;
begin
  if p_mode not in ('assalto','sopravvivenza','coordinate') or p_score not between 0 and 200 then raise exception 'Risultato non valido' using errcode = 'P0001'; end if;
  select best into old from chess.records where user_id = v and mode = p_mode;
  insert into chess.records (user_id, mode, best, week_best, week) values (v, p_mode, p_score, p_score, w)
  on conflict (user_id, mode) do update set best = greatest(chess.records.best, p_score),
    week_best = case when chess.records.week = w then greatest(chess.records.week_best, p_score) else p_score end, week = w, at = now();
  xp := chess.add_xp(v, 'record', least(p_score, 25), 75, case when p_mode = 'coordinate' then '{}'::jsonb else jsonb_build_object('puzzles', p_score) end);
  if p_mode <> 'coordinate' and p_score >= 20 then perform chess.award(v, 'assalto-20'); end if;
  return jsonb_build_object('xp', xp, 'best', greatest(coalesce(old, 0), p_score), 'isBest', p_score > coalesce(old, 0));
end $$;

create or replace function public.add_reviews(p_items jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare v uuid := chess.player(); i jsonb; n integer := 0;
begin
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 12 then raise exception 'Dati non validi' using errcode = 'P0001'; end if;
  for i in select * from jsonb_array_elements(p_items) loop
    insert into chess.reviews (user_id, fen, solutions, line, played, theme)
    values (v, i ->> 'fen', array(select jsonb_array_elements_text(i -> 'solutions')), array(select jsonb_array_elements_text(coalesce(i -> 'line', '[]'))), i ->> 'played', coalesce(i ->> 'theme', 'partita'))
    on conflict (user_id, fen) do update set box = 0, due_at = now();
    n := n + 1;
  end loop;
  -- al massimo 200 esercizi: escono prima quelli già imparati, poi i più vecchi
  delete from chess.reviews where id in (select id from chess.reviews where user_id = v order by (box >= 5), created_at desc offset 200);
  return n;
exception when check_violation or not_null_violation then raise exception 'Dati non validi' using errcode = 'P0001';
end $$;

create or replace function public.my_reviews()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v uuid := chess.player();
begin
  return jsonb_build_object(
    'due', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'fen', fen, 'solutions', to_jsonb(solutions), 'line', to_jsonb(line), 'played', played, 'theme', theme, 'box', box) order by due_at), '[]')
              from (select * from chess.reviews where user_id = v and box < 5 and due_at <= now() order by due_at limit 20) r),
    'dueCount', (select count(*) from chess.reviews where user_id = v and box < 5 and due_at <= now()),
    'learning', (select count(*) from chess.reviews where user_id = v and box < 5),
    'learned', (select count(*) from chess.reviews where user_id = v and box = 5),
    'nextAt', (select min(due_at) from chess.reviews where user_id = v and box < 5 and due_at > now()));
end $$;

create or replace function public.answer_review(p_id uuid, p_ok boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v uuid := chess.player(); r chess.reviews; b integer; xp integer := 0;
begin
  select * into r from chess.reviews where id = p_id and user_id = v and due_at <= now() for update;
  if r.id is null then return jsonb_build_object('xp', 0); end if;
  b := case when p_ok then least(5, r.box + 1) else 0 end;
  update chess.reviews set box = b, due_at = case when not p_ok then now() + interval '10 minutes'
    else now() + make_interval(days => (array[1, 3, 7, 21, 60])[b]) end where id = p_id;
  if p_ok then xp := chess.add_xp(v, 'ripasso', 4, 80, '{"reviews": 1}'); end if;
  return jsonb_build_object('xp', xp, 'box', b);
end $$;

create or replace function public.save_solo_game(p_opponent text, p_color text, p_fen_start text, p_moves text[], p_result text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v uuid := chess.player(); o text; g uuid; xp integer := 0;
begin
  o := case when p_result = '1/2-1/2' then 'draw' when (p_result = '1-0') = (p_color = 'w') then 'win' else 'loss' end;
  insert into chess.solo_games (user_id, opponent, color, fen_start, moves, result, outcome) values (v, p_opponent, p_color, p_fen_start, p_moves, p_result, o) returning id into g;
  delete from chess.solo_games where id in (select id from chess.solo_games where user_id = v order by at desc offset 60);
  if cardinality(p_moves) >= 8 then
    xp := chess.add_xp(v, 'motore', case o when 'win' then 12 when 'draw' then 8 else 5 end, 60, jsonb_build_object('games', 1, 'wins', (o = 'win')::integer));
    if o = 'win' and p_opponent ~ '^bot-' then perform chess.award(v, 'primo-avversario'); end if;
    if o = 'win' and p_opponent = 'bot-atena' then perform chess.award(v, 'olimpo'); end if;
  end if;
  return jsonb_build_object('id', g, 'xp', xp);
exception when check_violation or not_null_violation then raise exception 'Partita non valida' using errcode = 'P0001';
end $$;

create or replace function public.solo_history()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v uuid := chess.player();
begin
  return jsonb_build_object(
    'games', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'opponent', opponent, 'color', color, 'result', result, 'outcome', outcome, 'at', at, 'ply', cardinality(moves)) order by at desc), '[]')
                from (select * from chess.solo_games where user_id = v order by at desc limit 30) x),
    'beaten', (select coalesce(jsonb_agg(distinct opponent), '[]') from chess.solo_games where user_id = v and outcome = 'win' and opponent ~ '^bot-'));
end $$;

create or replace function public.solo_game(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v uuid := chess.player(); g chess.solo_games;
begin
  select * into g from chess.solo_games where id = p_id and user_id = v;
  if g.id is null then raise exception 'Partita non trovata' using errcode = 'P0001'; end if;
  return jsonb_build_object('id', g.id, 'opponent', g.opponent, 'color', g.color, 'fenStart', g.fen_start, 'moves', to_jsonb(g.moves), 'result', g.result, 'at', g.at);
end $$;

-- Quota giornaliera dell'allenatore IA: la chiama la Edge Function con l'accesso dell'utente
-- Niente aiuti sulle partite online ancora aperte.
create or replace function public.ai_take(p_fen text default null)
returns integer language plpgsql security definer set search_path = '' as $$
declare v uuid := chess.player(); n integer; q constant integer := 120;
begin
  if exists (select 1 from chess.games where status = 'active' and deadline > now() and v in (white_id, black_id)
              and (days is null or split_part(fen, ' ', 1) = split_part(coalesce(p_fen, ''), ' ', 1))) then
    raise exception 'Durante una partita online l''allenatore non può aiutarti. Torna a partita finita.' using errcode = 'P0001'; end if;
  insert into chess.ai_usage (user_id, day, used) values (v, chess.today(), 1)
  on conflict (user_id, day) do update set used = chess.ai_usage.used + 1 returning used into n;
  if n > q then raise exception 'Per oggi hai finito le domande all''allenatore IA. Tornano domani.' using errcode = 'P0001'; end if;
  return q - n;
end $$;
