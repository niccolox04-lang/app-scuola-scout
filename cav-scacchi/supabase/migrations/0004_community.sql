-- CAV-Scacchi · 0004 · Classifiche, schede giocatore, segnalazioni, amministrazione, dati personali

create table chess.reports (
  id uuid primary key default gen_random_uuid(),
  reporter uuid references chess.profiles (id) on delete set null,
  reported uuid not null references chess.profiles (id) on delete cascade,
  reason text not null check (reason in ('nickname','motore','comportamento')),
  game_id uuid references chess.games (id) on delete set null,
  status text not null default 'open' check (status in ('open','closed')),
  at timestamptz not null default now()
);
create index reports_open_idx on chess.reports (status, at desc);
create index reports_reported_idx on chess.reports (reported);
create index reports_reporter_idx on chess.reports (reporter);
create index reports_game_idx on chess.reports (game_id);

create table chess.audit (
  id bigint generated always as identity primary key,
  actor uuid, action text not null, target uuid, detail text, at timestamptz not null default now()
);

create or replace function public.leaderboard(p_kind text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v uuid := chess.player(); w date := date_trunc('week', chess.today())::date;
begin
  if p_kind = 'classi' then
    return (select coalesce(jsonb_agg(jsonb_build_object('class', c, 'xp', xp, 'players', n,
        'mine', c = (select class_year || class_section from chess.profiles where id = v)) order by xp desc, c), '[]')
      from (select p.class_year || p.class_section c, sum(a.xp) xp, count(distinct p.id) n
              from chess.activity a join chess.profiles p on p.id = a.user_id
             where a.day >= w and a.xp > 0 and p.class_year is not null and p.status = 'active' group by 1) x);
  end if;
  if p_kind not in ('settimana','lampo','rapida','giorni','assalto') then raise exception 'Classifica non valida' using errcode = 'P0001'; end if;
  return (
    with s as (
      select a.user_id, sum(a.xp)::integer val from chess.activity a where p_kind = 'settimana' and a.day >= w group by 1 having sum(a.xp) > 0
      union all select user_id, rating from chess.ratings where category = p_kind and games >= 5
      union all select user_id, week_best from chess.records where p_kind = 'assalto' and mode = 'assalto' and week = w and week_best > 0),
    r as (select s.*, rank() over (order by val desc) pos from s join chess.profiles p on p.id = s.user_id
           where p.nickname is not null and p.status = 'active' and (p.in_rankings or p.id = v))
    select coalesce(jsonb_agg(jsonb_build_object('pos', pos, 'player', chess.card(user_id), 'value', val, 'me', user_id = v) order by pos, user_id), '[]')
      from r where pos <= 50 or user_id = v);
end $$;

create or replace function public.search_players(p_query text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v uuid := chess.player(); q text := regexp_replace(coalesce(p_query, ''), '[^A-Za-z0-9_]', '', 'g');
begin
  if q = '' then   -- senza testo: avversari recenti
    return (select coalesce(jsonb_agg(chess.card(o) order by last desc), '[]') from (
      select case when white_id = v then black_id else white_id end o, max(created_at) last from chess.games
       where v in (white_id, black_id) and white_id is not null and black_id is not null group by 1 order by 2 desc limit 8) x);
  end if;
  return (select coalesce(jsonb_agg(chess.card(id)), '[]') from (
    select id from chess.profiles where id <> v and status = 'active' and nickname is not null
       and lower(nickname) like replace(lower(q), '_', '\_') || '%' order by last_seen_at desc limit 10) x);
end $$;

create or replace function public.player_profile(p_nickname text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v uuid := chess.player(); p chess.profiles;
begin
  select * into p from chess.profiles where lower(nickname) = lower(p_nickname) and status = 'active';
  if p.id is null then raise exception 'Giocatore non trovato' using errcode = 'P0001'; end if;
  return jsonb_build_object('player', chess.card(p.id), 'me', p.id = v, 'xp', p.xp_total, 'streak', case when p.streak_day >= chess.today() - 1 - p.freezes then p.streak else 0 end,
    'ratings', (select jsonb_object_agg(category, jsonb_build_object('rating', rating, 'games', games, 'wins', wins, 'draws', draws, 'losses', losses)) from chess.ratings where user_id = p.id and category <> 'tattiche'),
    'badges', (select coalesce(jsonb_agg(badge order by at), '[]') from chess.badges where user_id = p.id),
    'versus', (select jsonb_build_object('wins', count(*) filter (where (g.white_id = v) = (g.result = '1-0') and g.result <> '1/2-1/2'),
                 'draws', count(*) filter (where g.result = '1/2-1/2'), 'losses', count(*) filter (where (g.white_id = v) <> (g.result = '1-0') and g.result <> '1/2-1/2'))
       from chess.games g where g.status = 'finished' and g.result <> '*' and v <> p.id and ((g.white_id = v and g.black_id = p.id) or (g.black_id = v and g.white_id = p.id))));
end $$;

create or replace function public.report_player(p_nickname text, p_reason text, p_game uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v uuid := chess.player(); o uuid;
begin
  select id into o from chess.profiles where lower(nickname) = lower(p_nickname);
  if o is null or o = v or p_reason not in ('nickname','motore','comportamento') then raise exception 'Segnalazione non valida' using errcode = 'P0001'; end if;
  if (select count(*) from chess.reports where reporter = v and at > now() - interval '1 day') >= 5 then raise exception 'Hai già inviato 5 segnalazioni oggi' using errcode = 'P0001'; end if;
  if exists (select 1 from chess.reports where reporter = v and reported = o and status = 'open' and reason = p_reason) then return; end if;
  insert into chess.reports (reporter, reported, reason, game_id)
    values (v, o, p_reason, (select id from chess.games where id = p_game and v in (white_id, black_id)));
end $$;

-- ------------------------------------------------------------------
-- Amministrazione: il ruolo è controllato a ogni chiamata e tutto resta nel registro
-- ------------------------------------------------------------------
create or replace function chess.admin() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v uuid := chess.uid();
begin
  if not exists (select 1 from chess.profiles where id = v and role = 'admin') then raise exception 'Non autorizzato' using errcode = '42501'; end if;
  return v;
end $$;

create or replace function public.admin_overview()
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform chess.admin();
  return jsonb_build_object(
    'players', (select count(*) from chess.profiles where nickname is not null),
    'activeWeek', (select count(distinct user_id) from chess.activity where day > chess.today() - 7),
    'gamesToday', (select count(*) from chess.games where (created_at at time zone 'Europe/Rome')::date = chess.today()),
    'aiToday', (select coalesce(sum(used), 0) from chess.ai_usage where day = chess.today()),
    'reports', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'player', chess.card(r.reported), 'status', p.status, 'reason', r.reason, 'game', r.game_id, 'at', r.at,
                  'total', (select count(*) from chess.reports x where x.reported = r.reported)) order by r.at desc), '[]')
                from chess.reports r join chess.profiles p on p.id = r.reported where r.status = 'open'),
    'suspended', (select coalesce(jsonb_agg(chess.card(id)), '[]') from chess.profiles where status = 'suspended'));
end $$;

create or replace function public.admin_action(p_action text, p_user uuid, p_report uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare a uuid := chess.admin(); r record;
begin
  if p_user = a and p_action <> 'close' then raise exception 'Non puoi farlo sul tuo account' using errcode = 'P0001'; end if;
  if p_action = 'suspend' then
    update chess.profiles set status = 'suspended' where id = p_user;
    delete from chess.seeks where user_id = p_user;
    for r in select id, white_id from chess.games where status = 'active' and p_user in (white_id, black_id) loop
      perform chess.finish_game(r.id, case when r.white_id = p_user then '0-1' else '1-0' end, 'abbandono');
    end loop;
  elsif p_action = 'restore' then update chess.profiles set status = 'active' where id = p_user;
  elsif p_action = 'reset-nickname' then
    update chess.profiles set nickname = 'Giocatore_' || substr(md5(random()::text), 1, 6) where id = p_user;
  elsif p_action <> 'close' then raise exception 'Azione non valida' using errcode = 'P0001'; end if;
  if p_report is not null then update chess.reports set status = 'closed' where id = p_report; end if;
  insert into chess.audit (actor, action, target, detail) values (a, p_action, p_user, p_report::text);
end $$;

-- ------------------------------------------------------------------
-- Dati personali: scaricarli ed eliminarli
-- ------------------------------------------------------------------
create or replace function public.export_my_data()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v uuid := chess.uid();
begin
  return jsonb_build_object(
    'email', (select email from auth.users where id = v),
    'profilo', (select to_jsonb(p) from chess.profiles p where id = v),
    'punteggi', (select jsonb_agg(to_jsonb(r) - 'user_id') from chess.ratings r where user_id = v),
    'attivita', (select jsonb_agg(to_jsonb(a) - 'user_id') from chess.activity a where user_id = v),
    'lezioni', (select jsonb_agg(to_jsonb(l) - 'user_id') from chess.lessons l where user_id = v),
    'tattiche', (select jsonb_agg(to_jsonb(l) - 'user_id') from chess.puzzle_log l where user_id = v),
    'ripasso', (select jsonb_agg(to_jsonb(l) - 'user_id') from chess.reviews l where user_id = v),
    'record', (select jsonb_agg(to_jsonb(l) - 'user_id') from chess.records l where user_id = v),
    'traguardi', (select jsonb_agg(to_jsonb(l) - 'user_id') from chess.badges l where user_id = v),
    'partite_motore', (select jsonb_agg(to_jsonb(l) - 'user_id') from chess.solo_games l where user_id = v),
    'partite_online', (select jsonb_agg(jsonb_build_object('data', created_at, 'colore', case when white_id = v then 'bianco' else 'nero' end, 'mosse', sans, 'risultato', result)) from chess.games where v in (white_id, black_id)),
    'messaggi', (select jsonb_agg(jsonb_build_object('codice', code, 'quando', at)) from chess.reactions where user_id = v),
    'segnalazioni_inviate', (select jsonb_agg(jsonb_build_object('motivo', reason, 'quando', at)) from chess.reports where reporter = v),
    'uso_ia', (select jsonb_agg(to_jsonb(l) - 'user_id') from chess.ai_usage l where user_id = v));
end $$;

create or replace function public.delete_my_account(p_confirm text)
returns void language plpgsql security definer set search_path = '' as $$
declare v uuid := auth.uid(); r record;
begin
  if v is null then raise exception 'Devi accedere' using errcode = '42501'; end if;
  if p_confirm is distinct from 'ELIMINA' then raise exception 'Scrivi ELIMINA per confermare' using errcode = 'P0001'; end if;
  for r in select id, white_id from chess.games where status = 'active' and v in (white_id, black_id) loop
    perform chess.finish_game(r.id, case when r.white_id = v then '0-1' else '1-0' end, 'abbandono');
  end loop;
  -- le partite restano all'avversario senza il tuo nome; tutto il resto si cancella
  delete from auth.users where id = v;
end $$;
