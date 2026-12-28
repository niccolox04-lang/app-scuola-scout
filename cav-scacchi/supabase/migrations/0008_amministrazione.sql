-- CAV-Scacchi · 0008 · Centro di amministrazione
-- Ogni funzione controlla il ruolo da sola (chess.admin) e ogni intervento resta nel registro.

create or replace function chess.conf(p_name text, p_default text)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select value from chess.config where name = p_name), p_default);
$$;

-- Le iscrizioni si possono chiudere; chi è già iscritto continua a entrare
create or replace function chess.guard_email()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not chess.is_school_email(new.email) then
    raise exception 'Usa la tua email istituzionale @lcavour.it' using errcode = 'P0001';
  end if;
  if tg_op = 'INSERT' and chess.conf('iscrizioni', 'true') = 'false' then
    raise exception 'Le iscrizioni sono chiuse' using errcode = 'P0001';
  end if;
  return new;
end $$;

-- Come prima, con in più l'avviso a tutti
create or replace function public.me()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v uuid := chess.uid(); p chess.profiles; a chess.activity; d date := chess.today();
begin
  update chess.profiles set last_seen_at = now() where id = v returning * into p;
  select * into a from chess.activity where user_id = v and day = d;
  return jsonb_build_object(
    'id', p.id, 'nickname', p.nickname, 'year', p.class_year, 'section', p.class_section, 'staff', p.is_staff,
    'piece', p.avatar_piece, 'color', p.avatar_color, 'goal', p.daily_goal, 'startWorld', p.start_world,
    'inRankings', p.in_rankings, 'admin', p.role = 'admin', 'notice', nullif(chess.conf('avviso', ''), ''), 'xp', p.xp_total,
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

create or replace function public.ai_take(p_fen text default null)
returns integer language plpgsql security definer set search_path = '' as $$
declare v uuid := chess.player(); n integer; q integer := chess.conf('ia_limite', '120')::integer;
begin
  if exists (select 1 from chess.games where status = 'active' and deadline > now() and v in (white_id, black_id)
              and (days is null or split_part(fen, ' ', 1) = split_part(coalesce(p_fen, ''), ' ', 1))) then
    raise exception 'Durante una partita online l''allenatore non può aiutarti. Torna a partita finita.' using errcode = 'P0001'; end if;
  insert into chess.ai_usage (user_id, day, used) values (v, chess.today(), 1)
  on conflict (user_id, day) do update set used = chess.ai_usage.used + 1 returning used into n;
  if n > q then raise exception 'Per oggi hai finito le domande all''allenatore IA. Tornano domani.' using errcode = 'P0001'; end if;
  return q - n;
end $$;

-- Solo server: l'IA è accesa? quali fornitori sono spenti?
create or replace function public.ai_setup()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('on', chess.conf('ia', 'true') = 'true', 'off', chess.conf('ia_spenti', '[]')::jsonb);
$$;

-- ------------------------------------------------------------------
-- Panoramica e impostazioni
-- ------------------------------------------------------------------
create or replace function public.admin_overview()
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform chess.admin();
  return jsonb_build_object(
    'players', (select count(*) from chess.profiles where nickname is not null),
    'newWeek', (select count(*) from chess.profiles where nickname is not null and created_at > now() - interval '7 days'),
    'online', (select count(*) from chess.profiles where last_seen_at > now() - interval '2 minutes'),
    'activeWeek', (select count(distinct user_id) from chess.activity where day > chess.today() - 7),
    'gamesToday', (select count(*) from chess.games where (created_at at time zone 'Europe/Rome')::date = chess.today()),
    'gamesActive', (select count(*) from chess.games where status = 'active'),
    'lessonsWeek', (select coalesce(sum(lessons), 0) from chess.activity where day > chess.today() - 7),
    'aiToday', (select coalesce(sum(used), 0) from chess.ai_usage where day = chess.today()),
    'settings', jsonb_build_object('iscrizioni', chess.conf('iscrizioni', 'true') = 'true', 'ia', chess.conf('ia', 'true') = 'true',
       'ia_limite', chess.conf('ia_limite', '120')::integer, 'avviso', chess.conf('avviso', ''), 'ia_spenti', chess.conf('ia_spenti', '[]')::jsonb),
    'reports', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'player', chess.card(r.reported), 'status', p.status, 'reason', r.reason, 'game', r.game_id, 'at', r.at,
                  'total', (select count(*) from chess.reports x where x.reported = r.reported)) order by r.at desc), '[]')
                from chess.reports r join chess.profiles p on p.id = r.reported where r.status = 'open'),
    'suspended', (select count(*) from chess.profiles where status = 'suspended'));
end $$;

create or replace function public.admin_settings(p_values jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare a uuid := chess.admin(); k text; x jsonb; v text;
begin
  if jsonb_typeof(p_values) is distinct from 'object' then raise exception 'Impostazione non valida' using errcode = 'P0001'; end if;
  for k, x in select key, value from jsonb_each(p_values) loop
    v := case
      when k in ('iscrizioni','ia') and jsonb_typeof(x) = 'boolean' then x #>> '{}'
      when k = 'ia_limite' and x #>> '{}' ~ '^[0-9]{1,3}$' then (x #>> '{}')::integer::text
      when k = 'avviso' and jsonb_typeof(x) = 'string' and length(x #>> '{}') <= 200 then btrim(regexp_replace(x #>> '{}', '\s+', ' ', 'g'))
      when k = 'ia_spenti' and jsonb_typeof(x) = 'array' and jsonb_array_length(x) <= 40 and x::text ~ '^[][a-z0-9", ]*$' then x::text end;
    if v is null then raise exception 'Impostazione non valida' using errcode = 'P0001'; end if;
    insert into chess.config values (k, v) on conflict (name) do update set value = excluded.value;
    insert into chess.audit (actor, action, detail) values (a, 'impostazione', k || ': ' || v);
  end loop;
end $$;

create or replace function public.admin_ai_test()
returns void language plpgsql security definer set search_path = '' as $$
declare a uuid := chess.admin();
begin
  if (select count(*) from chess.audit where action = 'prova-ia' and at > now() - interval '1 minute') >= 3 then raise exception 'Aspetta un minuto prima di riprovare' using errcode = 'P0001'; end if;
  insert into chess.audit (actor, action) values (a, 'prova-ia');
end $$;

-- ------------------------------------------------------------------
-- Utenti
-- ------------------------------------------------------------------
create or replace function public.admin_users(p_query text default '', p_filter text default 'tutti', p_page integer default 0)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a uuid := chess.admin(); q text := lower(btrim(coalesce(p_query, ''))); j jsonb;
begin
  q := replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_');
  with f as (
    select p.id, p.nickname, p.role, p.status, p.last_seen_at, p.created_at, p.xp_total
      from chess.profiles p join auth.users u on u.id = p.id
     where (q = '' or lower(p.nickname) like '%' || q || '%' or lower(u.email) like q || '%' or lower(p.class_year || p.class_section) = q)
       and case p_filter when 'sospesi' then p.status = 'suspended' when 'admin' then p.role = 'admin' when 'personale' then p.is_staff
             when 'incompleti' then p.nickname is null when 'fermi' then p.last_seen_at < now() - interval '30 days' else true end)
  select jsonb_build_object('total', (select count(*) from f), 'rows', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'card', chess.card(x.id), 'admin', x.role = 'admin',
      'suspended', x.status = 'suspended', 'seen', x.last_seen_at, 'xp', x.xp_total) order by x.last_seen_at desc, x.id), '[]')
      from (select * from f order by last_seen_at desc, id limit 30 offset 30 * greatest(coalesce(p_page, 0), 0)) x)) into j;
  return j;
end $$;

-- La scheda mostra l'email: ogni apertura resta nel registro
create or replace function public.admin_user(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a uuid := chess.admin(); p chess.profiles;
begin
  select * into p from chess.profiles where id = p_id;
  if p.id is null then raise exception 'Utente non trovato' using errcode = 'P0001'; end if;
  insert into chess.audit (actor, action, target) values (a, 'scheda', p_id);
  return jsonb_build_object('id', p.id, 'card', chess.card(p.id), 'me', p.id = a, 'email', (select email from auth.users where id = p.id), 'admin', p.role = 'admin', 'suspended', p.status = 'suspended',
    'created', p.created_at, 'seen', p.last_seen_at, 'xp', p.xp_total, 'lessons', (select count(*) from chess.lessons where user_id = p.id),
    'ratings', (select coalesce(jsonb_object_agg(category, jsonb_build_object('rating', rating, 'games', games)), '{}') from chess.ratings where user_id = p.id),
    'aiToday', (select coalesce(sum(used), 0) from chess.ai_usage where user_id = p.id and day = chess.today()),
    'reports', (select coalesce(jsonb_agg(jsonb_build_object('reason', reason, 'at', at, 'open', status = 'open') order by at desc), '[]') from chess.reports where reported = p.id),
    'games', (select coalesce(jsonb_agg(x order by x ->> 'at' desc), '[]') from (select jsonb_build_object('id', g.id, 'opponent', chess.card(case when g.white_id = p.id then g.black_id else g.white_id end),
        'tc', g.tc, 'result', g.result, 'white', g.white_id = p.id, 'active', g.status = 'active', 'at', g.created_at) x
        from chess.games g where p.id in (g.white_id, g.black_id) order by g.created_at desc limit 8) y));
end $$;

create or replace function public.admin_action(p_action text, p_user uuid, p_report uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare a uuid := chess.admin(); r record; n text;
begin
  if p_action <> 'close' then
    if p_user = a then raise exception 'Non puoi farlo sul tuo account' using errcode = 'P0001'; end if;
    select nickname into n from chess.profiles where id = p_user;
    if not found then raise exception 'Utente non trovato' using errcode = 'P0001'; end if;
  end if;
  if p_action in ('suspend','delete') then
    update chess.profiles set status = 'suspended' where id = p_user;
    delete from chess.seeks where user_id = p_user;
    update chess.challenges set status = 'cancelled' where status = 'open' and p_user in (from_id, to_id);
    for r in select id, white_id from chess.games where status = 'active' and p_user in (white_id, black_id) loop
      perform chess.finish_game(r.id, case when r.white_id = p_user then '0-1' else '1-0' end, 'abbandono');
    end loop;
    if p_action = 'delete' then delete from auth.users where id = p_user; end if;
  elsif p_action = 'restore' then update chess.profiles set status = 'active' where id = p_user;
  elsif p_action = 'reset-nickname' then
    update chess.profiles set nickname = 'Giocatore_' || substr(md5(random()::text), 1, 6) where id = p_user;
  elsif p_action = 'make-admin' then
    if n is null or exists (select 1 from chess.profiles where id = p_user and status <> 'active') then raise exception 'Serve un account attivo e completo' using errcode = 'P0001'; end if;
    update chess.profiles set role = 'admin' where id = p_user;
  elsif p_action = 'remove-admin' then update chess.profiles set role = 'student' where id = p_user;
  elsif p_action <> 'close' then raise exception 'Azione non valida' using errcode = 'P0001'; end if;
  if p_report is not null then update chess.reports set status = 'closed' where id = p_report; end if;
  -- di chi viene eliminato non resta nemmeno il nickname
  insert into chess.audit (actor, action, target, detail) values (a, p_action, case when p_action <> 'delete' then p_user end, p_report::text);
end $$;

-- ------------------------------------------------------------------
-- Partite, tornei, bacheca
-- ------------------------------------------------------------------
create or replace function public.admin_games()
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform chess.admin();
  return jsonb_build_object(
    'games', (select coalesce(jsonb_agg(x), '[]') from (select jsonb_build_object('id', id, 'white', chess.card(white_id, category), 'black', chess.card(black_id, category), 'tc', tc, 'variant', variant,
                'rated', rated, 'ply', ply, 'at', created_at, 'deadline', deadline) x from chess.games where status = 'active' order by created_at desc limit 60) y),
    'tournaments', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'tc', t.tc, 'startsAt', t.starts_at, 'endsAt', t.ends_at, 'by', chess.card(t.created_by),
                'players', (select count(*) from chess.tournament_players where tournament_id = t.id)) order by t.starts_at desc), '[]') from chess.tournaments t where t.ends_at > now() - interval '7 days'),
    'board', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'from', chess.card(c.from_id), 'tc', c.tc, 'variant', c.variant, 'rated', c.rated) order by c.created_at desc), '[]')
                from chess.challenges c where c.to_id is null and c.status = 'open' and c.expires_at > now()));
end $$;

create or replace function public.admin_remove(p_kind text, p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare a uuid := chess.admin(); r record; d text;
begin
  if p_kind = 'partita' then perform chess.finish_game(p_id, '*', 'annullata');
  elsif p_kind = 'torneo' then
    for r in select id from chess.games where tournament_id = p_id and status = 'active' loop perform chess.finish_game(r.id, '*', 'annullata'); end loop;
    delete from chess.tournaments where id = p_id returning name into d;
  elsif p_kind = 'sfida' then update chess.challenges set status = 'cancelled' where id = p_id and status = 'open';
  else raise exception 'Azione non valida' using errcode = 'P0001'; end if;
  insert into chess.audit (actor, action, detail) values (a, 'togli-' || p_kind, coalesce(d, p_id::text));
end $$;

create or replace function public.admin_log()
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform chess.admin();
  return (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'actor', (select nickname from chess.profiles where id = x.actor), 'action', x.action,
      'target', (select nickname from chess.profiles where id = x.target), 'detail', case when x.action = 'impostazione' or x.action = 'togli-torneo' then x.detail end, 'at', x.at) order by x.id desc), '[]')
    from (select * from chess.audit order by id desc limit 100) x);
end $$;

-- Permessi, come in 0005
revoke all on all functions in schema chess from public, anon, authenticated;
do $$ declare f record; begin
  for f in select p.oid::regprocedure sig, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace
           and p.proname in ('me','ai_take','ai_setup','admin_overview','admin_settings','admin_ai_test','admin_users','admin_user','admin_action','admin_games','admin_remove','admin_log') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to %s', f.sig, case when f.proname = 'ai_setup' then 'service_role' else 'authenticated' end);
  end loop;
end $$;
