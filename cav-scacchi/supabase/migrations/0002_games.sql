-- CAV-Scacchi · 0002 · Partite online, ricerca avversario, sfide, tornei

create table chess.tournaments (
  id uuid primary key default gen_random_uuid(),
  created_by uuid references chess.profiles (id) on delete set null,
  name text not null,
  tc text not null check (tc in ('3+2','5+0','10+0')),
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  created_at timestamptz not null default now()
);
create index tournaments_time_idx on chess.tournaments (ends_at);
create index tournaments_creator_idx on chess.tournaments (created_by);

create table chess.tournament_players (
  tournament_id uuid not null references chess.tournaments (id) on delete cascade,
  user_id uuid not null references chess.profiles (id) on delete cascade,
  score integer not null default 0, games integer not null default 0, wins integer not null default 0,
  row_wins integer not null default 0, joined_at timestamptz not null default now(),
  primary key (tournament_id, user_id)
);
create index tournament_players_user_idx on chess.tournament_players (user_id);

create table chess.games (
  id uuid primary key default gen_random_uuid(),
  white_id uuid references chess.profiles (id) on delete set null,
  black_id uuid references chess.profiles (id) on delete set null,
  variant text not null default 'classica' check (variant in ('classica','collina','tre-scacchi','pedoni','cavalli')),
  tc text not null, category text not null check (category in ('lampo','rapida','giorni')),
  increment_ms integer not null default 0, days smallint,
  rated boolean not null default false,
  fen_start text not null, fen text not null,
  moves text[] not null default '{}', sans text[] not null default '{}',
  ply integer not null default 0,
  checks_w smallint not null default 0, checks_b smallint not null default 0,
  white_ms integer, black_ms integer,
  last_move_at timestamptz not null default now(), deadline timestamptz not null,
  status text not null default 'active' check (status in ('active','finished')),
  result text check (result in ('1-0','0-1','1/2-1/2','*')), reason text,
  draw_offer uuid, rematch_offer uuid, rematch_id uuid,
  tournament_id uuid references chess.tournaments (id) on delete set null,
  white_delta integer, black_delta integer,
  created_at timestamptz not null default now(), finished_at timestamptz,
  check (white_id is distinct from black_id or white_id is null)
);
create index games_white_idx on chess.games (white_id, status, created_at desc);
create index games_black_idx on chess.games (black_id, status, created_at desc);
create index games_deadline_idx on chess.games (deadline) where status = 'active';
create index games_tournament_idx on chess.games (tournament_id);

create table chess.seeks (
  user_id uuid primary key references chess.profiles (id) on delete cascade,
  tc text not null, variant text not null, rated boolean not null, rating integer not null,
  tournament_id uuid references chess.tournaments (id) on delete cascade,
  created_at timestamptz not null default now(), pinged_at timestamptz not null default now()
);
create index seeks_tournament_idx on chess.seeks (tournament_id);

create table chess.challenges (
  id uuid primary key default gen_random_uuid(),
  from_id uuid not null references chess.profiles (id) on delete cascade,
  to_id uuid references chess.profiles (id) on delete cascade,     -- null: sfida aperta in bacheca
  tc text not null, variant text not null, rated boolean not null,
  color text not null check (color in ('w','b','r')),
  status text not null default 'open' check (status in ('open','accepted','declined','cancelled')),
  game_id uuid references chess.games (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index challenges_to_idx on chess.challenges (to_id) where status = 'open';
create index challenges_from_idx on chess.challenges (from_id);
create index challenges_game_idx on chess.challenges (game_id);

create table chess.reactions (
  id bigint generated always as identity primary key,
  game_id uuid not null references chess.games (id) on delete cascade,
  user_id uuid not null references chess.profiles (id) on delete cascade,
  code text not null check (code in ('ciao','fortuna','bella','ops','grazie','rivincita')),
  at timestamptz not null default now()
);
create index reactions_game_idx on chess.reactions (game_id, id);
create index reactions_user_idx on chess.reactions (user_id);

-- ------------------------------------------------------------------
create or replace function chess.time_control(p_tc text)
returns table (category text, initial_ms integer, increment_ms integer, days smallint)
language sql immutable set search_path = '' as $$
  select v.c, v.i, v.n, v.d::smallint from (values
    ('3+2','lampo',180000,2000,null), ('5+0','lampo',300000,0,null),
    ('10+0','rapida',600000,0,null), ('15+10','rapida',900000,10000,null),
    ('1g','giorni',null,0,1), ('3g','giorni',null,0,3), ('7g','giorni',null,0,7)) v(t,c,i,n,d)
  where v.t = p_tc;
$$;

create or replace function chess.start_fen(p_variant text)
returns text language sql immutable set search_path = '' as $$
  select case p_variant
    when 'pedoni' then '4k3/pppppppp/8/8/8/8/PPPPPPPP/4K3 w - - 0 1'
    when 'cavalli' then 'rnnqknnr/pppppppp/8/8/8/8/PPPPPPPP/RNNQKNNR w KQkq - 0 1'
    else 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1' end;
$$;

create or replace function chess.create_game(p_white uuid, p_black uuid, p_tc text, p_variant text, p_rated boolean, p_tournament uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare t record; g uuid; f text := chess.start_fen(p_variant);
begin
  select * into t from chess.time_control(p_tc);
  if t.category is null then raise exception 'Tempo di gioco non valido' using errcode = 'P0001'; end if;
  insert into chess.games (white_id, black_id, variant, tc, category, increment_ms, days, rated, fen_start, fen, white_ms, black_ms, deadline, tournament_id)
  values (p_white, p_black, p_variant, p_tc, t.category, t.increment_ms, t.days, p_rated and p_variant = 'classica', f, f, t.initial_ms, t.initial_ms,
          -- partite dal vivo: 60 secondi per la prima mossa di ciascuno
          case when t.days is null then now() + interval '60 seconds' else now() + make_interval(days => t.days) end, p_tournament)
  returning id into g;
  delete from chess.seeks where user_id in (p_white, p_black);
  perform chess.signal(p_white, 'start', jsonb_build_object('game', g, 'live', t.days is null));
  perform chess.signal(p_black, 'start', jsonb_build_object('game', g, 'live', t.days is null));
  return g;
end $$;

-- Fine partita: risultato, punteggi Elo, esperienza, torneo, avvisi
create or replace function chess.finish_game(p_game uuid, p_result text, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  g chess.games; rw chess.ratings; rb chess.ratings; sw numeric; ew numeric; dw integer := 0; db integer := 0;
  u uuid; won boolean; drew boolean; t chess.tournaments;
begin
  select * into g from chess.games where id = p_game for update;
  if g.status <> 'active' then return; end if;
  sw := case p_result when '1-0' then 1 when '0-1' then 0 else 0.5 end;

  if p_result <> '*' and g.rated and g.white_id is not null and g.black_id is not null then
    select * into rw from chess.ratings where user_id = g.white_id and category = g.category for update;
    select * into rb from chess.ratings where user_id = g.black_id and category = g.category for update;
    ew := 1 / (1 + power(10::numeric, (rb.rating - rw.rating) / 400.0));
    dw := round((case when rw.games < 20 then 40 else 20 end) * (sw - ew));
    db := round((case when rb.games < 20 then 40 else 20 end) * (ew - sw));
    update chess.ratings set rating = greatest(100, rating + dw), peak = greatest(peak, rating + dw), games = games + 1,
      wins = wins + (sw = 1)::integer, draws = draws + (sw = 0.5)::integer, losses = losses + (sw = 0)::integer
      where user_id = g.white_id and category = g.category;
    update chess.ratings set rating = greatest(100, rating + db), peak = greatest(peak, rating + db), games = games + 1,
      wins = wins + (sw = 0)::integer, draws = draws + (sw = 0.5)::integer, losses = losses + (sw = 1)::integer
      where user_id = g.black_id and category = g.category;
  end if;

  update chess.games set status = 'finished', result = p_result, reason = p_reason, finished_at = now(),
    draw_offer = null, white_delta = dw, black_delta = db where id = p_game;

  -- le partite troppo corte non danno punti: niente vittorie regalate
  if p_result <> '*' and g.ply >= 8 then
    foreach u in array array[g.white_id, g.black_id] loop
      continue when u is null;
      won := (u = g.white_id and sw = 1) or (u = g.black_id and sw = 0);
      drew := sw = 0.5;
      perform chess.add_xp(u, 'partite', case when won then 20 when drew then 12 else 6 end, 150,
        jsonb_build_object('games', 1, 'wins', won::integer));
      if won then
        perform chess.award(u, 'prima-vittoria');
        if (select count(*) from chess.games x where x.status = 'finished' and x.ply >= 8
              and ((x.white_id = u and x.result = '1-0') or (x.black_id = u and x.result = '0-1'))) >= 10 then
          perform chess.award(u, 'dieci-vittorie');
        end if;
      end if;
    end loop;
  end if;

  if g.tournament_id is not null and p_result <> '*' then
    select * into t from chess.tournaments where id = g.tournament_id;
    if now() <= t.ends_at then
      foreach u in array array[g.white_id, g.black_id] loop
        won := (u = g.white_id and sw = 1) or (u = g.black_id and sw = 0);
        update chess.tournament_players set games = games + 1, wins = wins + won::integer,
          -- dalla terza vittoria di fila i punti raddoppiano
          score = score + case when won then case when row_wins >= 2 then 4 else 2 end when sw = 0.5 then 1 else 0 end,
          row_wins = case when won then row_wins + 1 else 0 end
        where tournament_id = g.tournament_id and user_id = u;
      end loop;
    end if;
  end if;
  perform chess.signal(g.white_id, 'game', jsonb_build_object('game', p_game));
  perform chess.signal(g.black_id, 'game', jsonb_build_object('game', p_game));
end $$;

-- Con il solo re non si può dare matto: se l'avversario finisce il tempo è patta
create or replace function chess.bare_king(p_fen text, p_color text)
returns boolean language sql immutable set search_path = '' as $$
  select case p_color when 'w' then split_part(p_fen, ' ', 1) !~ '[PNBRQ]' else split_part(p_fen, ' ', 1) !~ '[pnbrq]' end;
$$;

-- Chiude la partita se il tempo è finito. Restituisce true se l'ha chiusa.
create or replace function chess.check_time(p_game uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare g chess.games; turn text; other text;
begin
  select * into g from chess.games where id = p_game;
  if g.status is distinct from 'active' or now() < g.deadline then return false; end if;
  select * into g from chess.games where id = p_game for update;
  if g.status <> 'active' or now() < g.deadline then return false; end if;
  turn := split_part(g.fen, ' ', 2); other := case turn when 'w' then 'b' else 'w' end;
  if g.ply < 2 then perform chess.finish_game(p_game, '*', 'annullata');
  else
    if g.days is null then
      if turn = 'w' then update chess.games set white_ms = 0 where id = p_game; else update chess.games set black_ms = 0 where id = p_game; end if;
    end if;
    if g.variant <> 'collina' and chess.bare_king(g.fen, other) then perform chess.finish_game(p_game, '1/2-1/2', 'tempo-patta');
    else perform chess.finish_game(p_game, case turn when 'w' then '0-1' else '1-0' end, 'tempo'); end if;
  end if;
  return true;
end $$;

-- Pulizia periodica: partite scadute, ricerche e sfide vecchie
create or replace function chess.sweep()
returns void language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in select id from chess.games where status = 'active' and deadline < now() limit 200 loop perform chess.check_time(r.id); end loop;
  delete from chess.seeks where pinged_at < now() - case when tc ~ 'g$' then interval '3 days' else interval '1 minute' end;
  delete from chess.challenges where (status = 'open' and expires_at < now()) or (status <> 'open' and created_at < now() - interval '30 days');
end $$;

create or replace function chess.my_game(p_game uuid, p_user uuid)
returns chess.games language plpgsql security definer set search_path = '' as $$
declare g chess.games;
begin
  select * into g from chess.games where id = p_game and p_user in (white_id, black_id) for update;
  if g.id is null then raise exception 'Partita non trovata' using errcode = 'P0001'; end if;
  return g;
end $$;

create or replace function public.game_state(p_game uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v uuid := chess.player(); g chess.games;
begin
  perform chess.check_time(p_game);
  select * into g from chess.games where id = p_game and v in (white_id, black_id);
  if g.id is null then raise exception 'Partita non trovata' using errcode = 'P0001'; end if;
  update chess.profiles set last_seen_at = now() where id = v and last_seen_at < now() - interval '30 seconds';
  return jsonb_build_object(
    'id', g.id, 'me', v, 'color', case when g.white_id = v then 'w' else 'b' end,
    'white', chess.card(g.white_id, g.category), 'black', chess.card(g.black_id, g.category),
    'variant', g.variant, 'tc', g.tc, 'category', g.category, 'days', g.days, 'rated', g.rated,
    'fenStart', g.fen_start, 'fen', g.fen, 'moves', to_jsonb(g.moves), 'sans', to_jsonb(g.sans), 'ply', g.ply,
    'checks', jsonb_build_object('w', g.checks_w, 'b', g.checks_b),
    'whiteMs', g.white_ms, 'blackMs', g.black_ms, 'elapsedMs', floor(extract(epoch from now() - g.last_move_at) * 1000),
    'leftMs', floor(extract(epoch from g.deadline - now()) * 1000),
    'status', g.status, 'result', g.result, 'reason', g.reason, 'tournament', g.tournament_id,
    'drawOffer', case when g.draw_offer is null then null when g.draw_offer = v then 'me' else 'other' end,
    'rematchOffer', case when g.rematch_offer is null then null when g.rematch_offer = v then 'me' else 'other' end,
    'rematchId', g.rematch_id, 'delta', case when g.white_id = v then g.white_delta else g.black_delta end,
    'reactions', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'mine', r.user_id = v, 'code', r.code) order by r.id), '[]')
                    from chess.reactions r where r.game_id = g.id));
end $$;

-- Solo per la Edge Function play-move (chiave segreta): le regole sono già state controllate
create or replace function public.commit_move(
  p_game uuid, p_user uuid, p_ply integer, p_uci text, p_san text, p_fen text,
  p_checks_w smallint, p_checks_b smallint, p_result text, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare g chess.games; turn text; spent integer; left_ms integer; opp uuid;
begin
  if chess.check_time(p_game) then return jsonb_build_object('ok', false, 'error', 'Il tempo è finito'); end if;
  g := chess.my_game(p_game, p_user);
  if g.status <> 'active' then return jsonb_build_object('ok', false, 'error', 'La partita è finita'); end if;
  turn := split_part(g.fen, ' ', 2);
  if (turn = 'w' and g.white_id <> p_user) or (turn = 'b' and g.black_id <> p_user) then return jsonb_build_object('ok', false, 'error', 'Non è il tuo turno'); end if;
  if g.ply <> p_ply then return jsonb_build_object('ok', false, 'error', 'La posizione è cambiata'); end if;

  if g.days is null then
    left_ms := case turn when 'w' then g.white_ms else g.black_ms end;
    if g.ply >= 2 then
      -- fino a 250 ms di compensazione per la rete
      spent := greatest(0, floor(extract(epoch from now() - g.last_move_at) * 1000)::integer - 250);
      left_ms := left_ms - spent + g.increment_ms;
    end if;
    if turn = 'w' then g.white_ms := left_ms; else g.black_ms := left_ms; end if;
    g.deadline := case when g.ply + 1 < 2 then now() + interval '60 seconds'
      else now() + make_interval(secs => (case turn when 'w' then g.black_ms else g.white_ms end) / 1000.0 + 0.25) end;
  else
    g.deadline := now() + make_interval(days => g.days);
  end if;

  update chess.games set moves = moves || p_uci, sans = sans || p_san, fen = p_fen, ply = ply + 1,
    checks_w = p_checks_w, checks_b = p_checks_b, white_ms = g.white_ms, black_ms = g.black_ms,
    last_move_at = now(), deadline = g.deadline,
    draw_offer = case when draw_offer = p_user then draw_offer else null end   -- muovere rifiuta la patta altrui
  where id = p_game;
  if p_result is not null then perform chess.finish_game(p_game, p_result, p_reason);
  else
    opp := case when g.white_id = p_user then g.black_id else g.white_id end;
    perform chess.signal(opp, 'game', jsonb_build_object('game', p_game, 'ply', p_ply + 1));
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.game_action(p_game uuid, p_action text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v uuid := chess.player(); g chess.games; opp uuid; white boolean; n uuid;
begin
  perform chess.check_time(p_game);
  g := chess.my_game(p_game, v);
  white := g.white_id = v; opp := case when white then g.black_id else g.white_id end;
  if p_action = 'rematch' then
    if g.status <> 'finished' or opp is null or g.tournament_id is not null then raise exception 'Rivincita non disponibile' using errcode = 'P0001'; end if;
    if g.rematch_id is null then
      if g.rematch_offer = opp then
        n := chess.create_game(g.black_id, g.white_id, g.tc, g.variant, g.rated);
        update chess.games set rematch_id = n where id = p_game;
      else update chess.games set rematch_offer = v where id = p_game; end if;
    end if;
  elsif g.status <> 'active' then null;
  elsif p_action = 'resign' then
    if g.ply < 2 then perform chess.finish_game(p_game, '*', 'annullata');
    else perform chess.finish_game(p_game, case when white then '0-1' else '1-0' end, 'abbandono'); end if;
  elsif p_action = 'draw' then
    if g.ply < 2 then raise exception 'È troppo presto per la patta' using errcode = 'P0001'; end if;
    if g.draw_offer = opp then perform chess.finish_game(p_game, '1/2-1/2', 'accordo');
    else update chess.games set draw_offer = v where id = p_game; end if;
  elsif p_action = 'decline-draw' then update chess.games set draw_offer = null where id = p_game and draw_offer = opp;
  else raise exception 'Azione non valida' using errcode = 'P0001'; end if;
  perform chess.signal(opp, 'game', jsonb_build_object('game', p_game));
  return public.game_state(p_game);
end $$;

create or replace function public.send_reaction(p_game uuid, p_code text)
returns void language plpgsql security definer set search_path = '' as $$
declare v uuid := chess.player(); g chess.games;
begin
  g := chess.my_game(p_game, v);
  if (select count(*) from chess.reactions where game_id = p_game and user_id = v and at > now() - interval '1 minute') >= 5
    then raise exception 'Aspetta un attimo prima di mandare altri messaggi' using errcode = 'P0001'; end if;
  insert into chess.reactions (game_id, user_id, code) values (p_game, v, p_code);
  perform chess.signal(case when g.white_id = v then g.black_id else g.white_id end, 'game', jsonb_build_object('game', p_game));
exception when check_violation then raise exception 'Messaggio non valido' using errcode = 'P0001';
end $$;

-- ------------------------------------------------------------------
-- Ricerca avversario
-- ------------------------------------------------------------------
create or replace function public.find_opponent(p_tc text, p_variant text, p_rated boolean, p_tournament uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v uuid := chess.player(); t record; s chess.seeks; o chess.seeks; g uuid; r integer; tour chess.tournaments; w uuid; last_opp uuid;
begin
  select * into t from chess.time_control(p_tc);
  if t.category is null or t.category = 'giorni' and p_tournament is not null then raise exception 'Tempo di gioco non valido' using errcode = 'P0001'; end if;
  if p_variant not in ('classica','collina','tre-scacchi','pedoni','cavalli') then raise exception 'Variante non valida' using errcode = 'P0001'; end if;
  if p_tournament is not null then
    select x.* into tour from chess.tournaments x join chess.tournament_players p on p.tournament_id = x.id and p.user_id = v where x.id = p_tournament;
    if tour.id is null then raise exception 'Iscriviti prima al torneo' using errcode = 'P0001'; end if;
    if now() not between tour.starts_at and tour.ends_at then delete from chess.seeks where user_id = v; return jsonb_build_object('closed', true); end if;
    p_tc := tour.tc; p_variant := 'classica'; p_rated := true;
    select * into t from chess.time_control(p_tc);
  end if;
  -- un solo abbinamento alla volta: due persone non possono prendere lo stesso avversario
  perform pg_advisory_xact_lock(727401);

  -- una partita dal vivo già aperta ha la precedenza
  if t.category <> 'giorni' then
    select id into g from chess.games where status = 'active' and days is null and v in (white_id, black_id) and deadline > now() order by created_at desc limit 1;
    if g is not null then delete from chess.seeks where user_id = v; return jsonb_build_object('game', g); end if;
  elsif (select count(*) from chess.games where status = 'active' and days is not null and v in (white_id, black_id)) >= 20 then
    raise exception 'Hai già 20 partite a giorni aperte. Finiscine qualcuna.' using errcode = 'P0001';
  end if;

  select rating into r from chess.ratings where user_id = v and category = t.category;
  insert into chess.seeks (user_id, tc, variant, rated, rating, tournament_id) values (v, p_tc, p_variant, p_rated, r, p_tournament)
  on conflict (user_id) do update set
    created_at = case when (chess.seeks.tc, chess.seeks.variant, chess.seeks.rated, chess.seeks.tournament_id) is not distinct from
                           (excluded.tc, excluded.variant, excluded.rated, excluded.tournament_id) then chess.seeks.created_at else now() end,
    tc = excluded.tc, variant = excluded.variant, rated = excluded.rated, rating = excluded.rating, tournament_id = excluded.tournament_id, pinged_at = now()
  returning * into s;

  if p_tournament is not null then
    select case when white_id = v then black_id else white_id end into last_opp from chess.games
      where tournament_id = p_tournament and v in (white_id, black_id) order by created_at desc limit 1;
  end if;
  -- più si aspetta, più si allarga la differenza di punteggio accettata
  select * into o from chess.seeks x
   where x.user_id <> v and x.tc = s.tc and x.variant = s.variant and x.rated = s.rated
     and x.tournament_id is not distinct from s.tournament_id
     and x.pinged_at > now() - (case when t.category = 'giorni' then interval '3 days' else interval '20 seconds' end)
     and (s.tournament_id is not null or abs(x.rating - s.rating) <= 200 + 20 * extract(epoch from now() - least(x.created_at, s.created_at)))
     and (x.user_id is distinct from last_opp or least(x.created_at, s.created_at) < now() - interval '15 seconds')
   order by abs(x.rating - s.rating), x.created_at limit 1;
  if o.user_id is null then return jsonb_build_object('waiting', true, 'seconds', floor(extract(epoch from now() - s.created_at))); end if;

  w := case when random() < 0.5 then v else o.user_id end;
  g := chess.create_game(w, case when w = v then o.user_id else v end, p_tc, p_variant, p_rated, p_tournament);
  return jsonb_build_object('game', g);
end $$;

create or replace function public.cancel_search()
returns void language plpgsql security definer set search_path = '' as $$
begin delete from chess.seeks where user_id = chess.uid(); end $$;

-- ------------------------------------------------------------------
-- Sfide dirette e bacheca
-- ------------------------------------------------------------------
create or replace function public.create_challenge(p_nickname text, p_tc text, p_variant text, p_rated boolean, p_color text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid := chess.player(); o uuid; c uuid;
begin
  if not exists (select 1 from chess.time_control(p_tc)) or p_variant not in ('classica','collina','tre-scacchi','pedoni','cavalli') then
    raise exception 'Sfida non valida' using errcode = 'P0001'; end if;
  if p_nickname is not null then
    select id into o from chess.profiles where lower(nickname) = lower(p_nickname) and status = 'active';
    if o is null then raise exception 'Nessun giocatore con questo nickname' using errcode = 'P0001'; end if;
    if o = v then raise exception 'Non puoi sfidare te stesso' using errcode = 'P0001'; end if;
  end if;
  if (select count(*) from chess.challenges where from_id = v and status = 'open' and expires_at > now()) >= 8 then
    raise exception 'Hai già 8 sfide in attesa' using errcode = 'P0001'; end if;
  insert into chess.challenges (from_id, to_id, tc, variant, rated, color, expires_at)
  values (v, o, p_tc, p_variant, p_rated and p_variant = 'classica', p_color,
          now() + case when p_tc ~ 'g$' then interval '3 days' else interval '1 day' end) returning id into c;
  perform chess.signal(o, 'lobby', jsonb_build_object('challenge', c));
  return c;
end $$;

create or replace function public.answer_challenge(p_id uuid, p_accept boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid := chess.player(); c chess.challenges; g uuid; w uuid;
begin
  select * into c from chess.challenges where id = p_id for update;
  if c.id is null or c.status <> 'open' or c.expires_at < now() then raise exception 'Questa sfida non è più disponibile' using errcode = 'P0001'; end if;
  if c.from_id = v then
    update chess.challenges set status = 'cancelled' where id = p_id;
    perform chess.signal(c.to_id, 'lobby', '{}');
    return null;
  end if;
  if c.to_id is not null and c.to_id <> v then raise exception 'Questa sfida non è per te' using errcode = 'P0001'; end if;
  if not p_accept then
    if c.to_id is null then return null; end if;
    update chess.challenges set status = 'declined' where id = p_id;
    perform chess.signal(c.from_id, 'lobby', '{}');
    return null;
  end if;
  w := case c.color when 'w' then c.from_id when 'b' then v else case when random() < 0.5 then v else c.from_id end end;
  g := chess.create_game(w, case when w = v then c.from_id else v end, c.tc, c.variant, c.rated);
  update chess.challenges set status = 'accepted', game_id = g where id = p_id;
  return g;
end $$;

create or replace function chess.game_row(g chess.games, v uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', g.id, 'color', case when g.white_id = v then 'w' else 'b' end,
    'opponent', chess.card(case when g.white_id = v then g.black_id else g.white_id end, g.category),
    'variant', g.variant, 'tc', g.tc, 'category', g.category, 'days', g.days, 'rated', g.rated, 'fen', g.fen, 'ply', g.ply,
    'lastMove', g.moves[g.ply], 'myTurn', (split_part(g.fen, ' ', 2) = 'w') = (g.white_id = v),
    'leftMs', floor(extract(epoch from g.deadline - now()) * 1000), 'status', g.status, 'result', g.result, 'reason', g.reason,
    'outcome', case when g.status = 'active' or g.result = '*' then null when g.result = '1/2-1/2' then 'draw'
                    when (g.result = '1-0') = (g.white_id = v) then 'win' else 'loss' end,
    'delta', case when g.white_id = v then g.white_delta else g.black_delta end, 'at', coalesce(g.finished_at, g.created_at));
$$;

create or replace function public.lobby()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v uuid := chess.player(); r record;
begin
  update chess.profiles set last_seen_at = now() where id = v;
  for r in select id from chess.games where status = 'active' and v in (white_id, black_id) and deadline < now() loop perform chess.check_time(r.id); end loop;
  return jsonb_build_object(
    'online', (select count(*) from chess.profiles where last_seen_at > now() - interval '2 minutes' and nickname is not null),
    'searching', (select count(*) from chess.seeks where pinged_at > now() - interval '20 seconds' and user_id <> v),
    'games', (select coalesce(jsonb_agg(chess.game_row(g, v) order by ((split_part(g.fen, ' ', 2) = 'w') = (g.white_id = v)) desc, g.deadline), '[]')
                from chess.games g where g.status = 'active' and v in (g.white_id, g.black_id)),
    'incoming', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'from', chess.card(c.from_id, (select category from chess.time_control(c.tc))), 'tc', c.tc, 'variant', c.variant, 'rated', c.rated,
                    'color', case c.color when 'w' then 'b' when 'b' then 'w' else 'r' end) order by c.created_at desc), '[]')
                  from chess.challenges c where c.to_id = v and c.status = 'open' and c.expires_at > now()),
    'outgoing', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'to', case when c.to_id is null then null else chess.card(c.to_id) end, 'tc', c.tc, 'variant', c.variant, 'rated', c.rated) order by c.created_at desc), '[]')
                  from chess.challenges c where c.from_id = v and c.status = 'open' and c.expires_at > now()),
    'board', (select coalesce(jsonb_agg(x.j), '[]') from (select jsonb_build_object('id', c.id, 'from', chess.card(c.from_id, (select category from chess.time_control(c.tc))), 'tc', c.tc, 'variant', c.variant, 'rated', c.rated,
                    'color', case c.color when 'w' then 'b' when 'b' then 'w' else 'r' end) j
                  from chess.challenges c where c.to_id is null and c.from_id <> v and c.status = 'open' and c.expires_at > now() order by c.created_at desc limit 30) x),
    'tournaments', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'tc', t.tc, 'startsAt', t.starts_at, 'endsAt', t.ends_at,
                      'players', (select count(*) from chess.tournament_players p where p.tournament_id = t.id),
                      'joined', exists (select 1 from chess.tournament_players p where p.tournament_id = t.id and p.user_id = v)) order by t.starts_at), '[]')
                    from chess.tournaments t where t.ends_at > now() - interval '12 hours'));
end $$;

create or replace function public.game_history(p_limit integer default 20, p_before timestamptz default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v uuid := chess.player();
begin
  return (select coalesce(jsonb_agg(chess.game_row(x, v) order by x.finished_at desc), '[]') from (
    select * from chess.games g where g.status = 'finished' and g.result <> '*' and v in (g.white_id, g.black_id)
      and (p_before is null or g.finished_at < p_before) order by g.finished_at desc limit least(greatest(p_limit, 1), 50)) x);
end $$;

-- ------------------------------------------------------------------
-- Tornei "arena"
-- ------------------------------------------------------------------
create or replace function public.create_tournament(p_tc text, p_starts_in_min integer, p_minutes integer)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid := chess.player(); t uuid; s timestamptz;
begin
  if p_minutes not in (30, 60, 90) or p_starts_in_min not between 0 and 10080 or p_tc not in ('3+2','5+0','10+0') then
    raise exception 'Controlla durata e orario del torneo' using errcode = 'P0001'; end if;
  if exists (select 1 from chess.tournaments where created_by = v and ends_at > now()) then
    raise exception 'Hai già un torneo aperto' using errcode = 'P0001'; end if;
  s := now() + make_interval(mins => p_starts_in_min);
  insert into chess.tournaments (created_by, name, tc, starts_at, ends_at)
    select v, 'Arena di ' || nickname, p_tc, s, s + make_interval(mins => p_minutes) from chess.profiles where id = v returning id into t;
  insert into chess.tournament_players (tournament_id, user_id) values (t, v);
  return t;
end $$;

create or replace function public.join_tournament(p_id uuid, p_join boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v uuid := chess.player();
begin
  if not exists (select 1 from chess.tournaments where id = p_id and ends_at > now()) then raise exception 'Il torneo è finito' using errcode = 'P0001'; end if;
  if p_join then insert into chess.tournament_players (tournament_id, user_id) values (p_id, v) on conflict do nothing;
  else
    delete from chess.seeks where user_id = v and tournament_id = p_id;
    delete from chess.tournament_players where tournament_id = p_id and user_id = v and games = 0;
  end if;
end $$;

create or replace function public.tournament_state(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v uuid := chess.player(); t chess.tournaments;
begin
  select * into t from chess.tournaments where id = p_id;
  if t.id is null then raise exception 'Torneo non trovato' using errcode = 'P0001'; end if;
  return jsonb_build_object('id', t.id, 'name', t.name, 'tc', t.tc, 'startsAt', t.starts_at, 'endsAt', t.ends_at,
    'startsInMs', floor(extract(epoch from t.starts_at - now()) * 1000), 'endsInMs', floor(extract(epoch from t.ends_at - now()) * 1000),
    'joined', exists (select 1 from chess.tournament_players where tournament_id = p_id and user_id = v),
    'players', (select coalesce(jsonb_agg(jsonb_build_object('player', chess.card(p.user_id, (select category from chess.time_control(t.tc))), 'me', p.user_id = v,
        'score', p.score, 'games', p.games, 'wins', p.wins, 'fire', p.row_wins >= 2) order by p.score desc, p.wins desc, p.joined_at), '[]')
      from chess.tournament_players p where p.tournament_id = p_id));
end $$;
