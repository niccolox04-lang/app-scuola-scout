-- CAV-Scacchi · 0007 · Avvisi sul telefono per le partite a giorni, e chi sta aspettando un avversario
-- L'avviso che parte dal server è vuoto: il testo lo scrive l'app, quindi a Google, Apple e Mozilla non arriva nessun dato della partita.

create table chess.config (name text primary key, value text not null);

create table chess.push_subs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references chess.profiles (id) on delete cascade,
  -- solo i servizi dei browser: il server non deve poter essere mandato altrove
  endpoint text not null unique check (length(endpoint) < 700 and endpoint ~ '^https://(fcm\.googleapis\.com|web\.push\.apple\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)/[A-Za-z0-9_\-./:=%?&~+]+$'),
  created_at timestamptz not null default now()
);
create index push_subs_user_idx on chess.push_subs (user_id);

create table chess.push_queue (
  user_id uuid primary key references chess.profiles (id) on delete cascade,
  due_at timestamptz not null
);
alter table chess.games add column reminded_ply integer;

-- Un minuto di attesa: chi ha l'app aperta vede già tutto e non viene disturbato
create or replace function chess.push_enqueue(p_user uuid)
returns void language sql security definer set search_path = '' as $$
  insert into chess.push_queue (user_id, due_at)
  select p_user, now() + interval '1 minute' where exists (select 1 from chess.push_subs where user_id = p_user)
  on conflict (user_id) do nothing;
$$;

create or replace function chess.on_daily_game()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.days is null or new.status <> 'active' then return null; end if;
  if tg_op = 'INSERT' then perform chess.push_enqueue(new.white_id); perform chess.push_enqueue(new.black_id);
  elsif new.ply > old.ply then perform chess.push_enqueue(case split_part(new.fen, ' ', 2) when 'w' then new.white_id else new.black_id end); end if;
  return null;
end $$;
create trigger cav_daily_game after insert or update of ply on chess.games for each row execute function chess.on_daily_game();

create or replace function chess.on_challenge()
returns trigger language plpgsql security definer set search_path = '' as $$
begin if new.to_id is not null then perform chess.push_enqueue(new.to_id); end if; return null; end $$;
create trigger cav_challenge after insert on chess.challenges for each row execute function chess.on_challenge();

-- Ogni minuto: promemoria quando mancano meno di sei ore, poi chiama la funzione "avvisi" se c'è qualcosa da mandare
create or replace function chess.push_tick()
returns void language plpgsql security definer set search_path = '' as $$
declare r record; u text;
begin
  for r in update chess.games set reminded_ply = ply where status = 'active' and days is not null and deadline between now() and now() + interval '6 hours'
             and reminded_ply is distinct from ply returning white_id, black_id, fen loop
    perform chess.push_enqueue(case split_part(r.fen, ' ', 2) when 'w' then r.white_id else r.black_id end);
  end loop;
  select value into u from chess.config where name = 'functions_url';
  if u is not null and exists (select 1 from chess.push_queue where due_at <= now()) then
    execute 'select net.http_post(url := $1, body := ''{}''::jsonb)' using u || '/avvisi';
  end if;
end $$;

-- Solo server: svuota la coda e dice a chi mandare l'avviso, se c'è ancora qualcosa che lo aspetta
create or replace function public.push_take()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare j jsonb;
begin
  with q as (delete from chess.push_queue where user_id in (select user_id from chess.push_queue where due_at <= now() order by due_at limit 200 for update skip locked) returning user_id),
  ok as (select p.id from q join chess.profiles p on p.id = q.user_id
          where p.status = 'active' and p.last_seen_at < now() - interval '75 seconds'
            and (exists (select 1 from chess.games g where g.status = 'active' and g.days is not null and g.deadline > now()
                          and ((g.white_id = p.id and split_part(g.fen, ' ', 2) = 'w') or (g.black_id = p.id and split_part(g.fen, ' ', 2) = 'b')))
              or exists (select 1 from chess.challenges c where c.to_id = p.id and c.status = 'open' and c.expires_at > now())))
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'endpoint', s.endpoint)), '[]') into j from ok join chess.push_subs s on s.user_id = ok.id;
  return j;
end $$;

-- Solo server: firma degli avvisi. La crea la funzione la prima volta e resta qui, chiusa a tutti gli utenti.
create or replace function public.push_keys(p_public text default null, p_private text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if p_public is not null and p_private is not null then
    insert into chess.config values ('push', jsonb_build_object('public', p_public, 'private', p_private)::text) on conflict do nothing;
  end if;
  return (select value::jsonb from chess.config where name = 'push');
end $$;
create or replace function public.push_gone(p_ids uuid[])
returns void language sql security definer set search_path = '' as $$ delete from chess.push_subs where id = any (p_ids); $$;

create or replace function public.push_key()
returns text language plpgsql security definer set search_path = '' as $$
begin perform chess.player(); return (select value::jsonb ->> 'public' from chess.config where name = 'push'); end $$;

create or replace function public.push_subscribe(p_endpoint text)
returns void language plpgsql security definer set search_path = '' as $$
declare v uuid := chess.player();
begin
  insert into chess.push_subs (user_id, endpoint) values (v, p_endpoint) on conflict (endpoint) do update set user_id = v, created_at = now();
  delete from chess.push_subs where id in (select id from chess.push_subs where user_id = v order by created_at desc offset 5);
exception when check_violation or not_null_violation then raise exception 'Questo browser non può ricevere avvisi' using errcode = 'P0001';
end $$;
create or replace function public.push_unsubscribe(p_endpoint text)
returns void language sql security definer set search_path = '' as $$ delete from chess.push_subs where user_id = chess.uid() and endpoint = p_endpoint; $$;

-- Partite a giorni in cerca di avversario: la mia, e quante ne aspettano altre persone
create or replace function public.waiting()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v uuid := chess.player();
begin
  return jsonb_build_object(
    'mine', (select jsonb_build_object('tc', tc, 'variant', variant, 'rated', rated) from chess.seeks where user_id = v and tc ~ 'g$' and pinged_at > now() - interval '3 days'),
    'others', (select coalesce(jsonb_agg(jsonb_build_object('tc', tc, 'variant', variant, 'rated', rated, 'n', n) order by n desc, tc), '[]') from
                (select s.tc, s.variant, s.rated, count(*) n from chess.seeks s where s.user_id <> v and s.tc ~ 'g$' and s.pinged_at > now() - interval '3 days' group by 1, 2, 3) x));
end $$;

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
    'dispositivi_con_avvisi', (select jsonb_agg(jsonb_build_object('indirizzo', endpoint, 'dal', created_at)) from chess.push_subs where user_id = v),
    'uso_ia', (select jsonb_agg(to_jsonb(l) - 'user_id') from chess.ai_usage l where user_id = v));
end $$;

-- Permessi, come in 0005
alter table chess.config enable row level security;
alter table chess.push_subs enable row level security;
alter table chess.push_queue enable row level security;
revoke all on all tables in schema chess from public, anon, authenticated;
revoke all on all functions in schema chess from public, anon, authenticated;
do $$ declare f record; begin
  for f in select p.oid::regprocedure sig, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace
           and p.proname in ('push_take','push_keys','push_gone','push_key','push_subscribe','push_unsubscribe','waiting','export_my_data') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to %s', f.sig, case when f.proname in ('push_take','push_keys','push_gone') then 'service_role' else 'authenticated' end);
  end loop;
end $$;

do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net;
    perform cron.schedule('cav-scacchi-avvisi', '* * * * *', 'select chess.push_tick()');
  end if;
end $$;
