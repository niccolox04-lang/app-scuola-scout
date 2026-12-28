-- =============================================================
-- CAV-FC · Migrazione 0004 · Pronostici, ledger punti, classifica
-- Stato: SCRITTA, NON ESEGUITA.
-- Principio: il client non assegna mai punti. Il ledger è append-only
-- e l'assegnazione è idempotente tramite idempotency_key unica.
-- =============================================================

create schema if not exists game;

-- Un utente può partecipare solo con classe valida e account attivo (sezione 6.4)
create or replace function core.has_class(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from core.profiles
    where id = p_user
      and class_year is not null
      and account_status = 'active'
  );
$$;

-- -------------------------------------------------------------
-- Ledger dei punti (sezione 15.5)
-- -------------------------------------------------------------
create table game.point_transactions (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references auth.users (id) on delete restrict,
  amount           integer not null check (amount between -1000 and 1000 and amount <> 0),
  reason           text not null check (char_length(reason) between 1 and 80),
  source_type      text not null check (char_length(source_type) between 1 and 40),
  source_id        text not null check (char_length(source_id) between 1 and 80),
  idempotency_key  text not null unique,
  created_at       timestamptz not null default now()
);

create index point_tx_user_idx on game.point_transactions (user_id);

create or replace function game.block_ledger_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Il ledger dei punti è append-only. Per correggere usare una transazione compensativa tracciata.'
    using errcode = '42501';
end;
$$;

create trigger ledger_no_update
  before update or delete on game.point_transactions
  for each row execute function game.block_ledger_mutation();

create trigger ledger_no_truncate
  before truncate on game.point_transactions
  for each statement execute function game.block_ledger_mutation();

-- -------------------------------------------------------------
-- Domande di pronostico (sezione 8.1)
-- -------------------------------------------------------------
create type game.question_status as enum ('draft', 'open', 'closed', 'settled', 'void');

create table game.prediction_questions (
  id              uuid primary key default gen_random_uuid(),
  match_id        uuid not null references football.matches (id) on delete restrict,
  prompt          text not null check (char_length(prompt) between 5 and 200),
  options         jsonb not null,
  points          integer not null check (points between 1 and 100),
  closes_at       timestamptz not null,
  status          game.question_status not null default 'draft',
  correct_option  text,
  settled_at      timestamptz,
  settled_by      uuid references auth.users (id) on delete set null,
  created_by      uuid references auth.users (id) on delete set null,
  created_at      timestamptz not null default now(),
  constraint options_is_array check (
    jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 2 and 8
  ),
  constraint settled_consistency check (
    (status = 'settled' and correct_option is not null and settled_at is not null)
    or (status <> 'settled')
  )
);

create index prediction_questions_match_idx on game.prediction_questions (match_id);

-- -------------------------------------------------------------
-- Pronostici: un solo pronostico per utente e domanda
-- -------------------------------------------------------------
create table game.predictions (
  user_id      uuid not null references auth.users (id) on delete cascade,
  question_id  uuid not null references game.prediction_questions (id) on delete cascade,
  option       text not null check (char_length(option) between 1 and 80),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  primary key (user_id, question_id)
);

-- Blocco effettivo lato database: nessuna modifica dopo la scadenza (sezione 8.1)
create or replace function game.enforce_prediction_window()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  q game.prediction_questions;
begin
  select * into q from game.prediction_questions where id = new.question_id;
  if not found then
    raise exception 'Domanda inesistente' using errcode = 'P0002';
  end if;
  if q.status <> 'open' or now() >= q.closes_at then
    raise exception 'Pronostici chiusi per questa domanda' using errcode = '42501';
  end if;
  if not (q.options ? new.option) then
    raise exception 'Opzione non valida' using errcode = '22023';
  end if;
  if tg_op = 'UPDATE' and (new.user_id <> old.user_id or new.question_id <> old.question_id) then
    raise exception 'Campi non modificabili' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create trigger predictions_window
  before insert or update on game.predictions
  for each row execute function game.enforce_prediction_window();

-- Invio o modifica: solo per utenti con classe valida
create or replace function game.submit_prediction(p_question uuid, p_option text)
returns game.predictions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v game.predictions;
begin
  if (select auth.uid()) is null then
    raise exception 'Non autenticato' using errcode = '42501';
  end if;
  if not core.has_class((select auth.uid())) then
    raise exception 'Completa il profilo con la classe per partecipare' using errcode = '42501';
  end if;

  insert into game.predictions (user_id, question_id, option)
  values ((select auth.uid()), p_question, p_option)
  on conflict (user_id, question_id)
  do update set option = excluded.option
  returning * into v;

  return v;
end;
$$;

-- Assegnazione del risultato: solo admin, una sola volta, idempotente
create or replace function game.settle_question(p_question uuid, p_correct text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  q game.prediction_questions;
  r record;
  awarded integer := 0;
begin
  if not core.has_role('admin') then
    raise exception 'Operazione riservata agli amministratori' using errcode = '42501';
  end if;

  select * into q from game.prediction_questions where id = p_question for update;
  if not found then
    raise exception 'Domanda inesistente' using errcode = 'P0002';
  end if;
  if q.status = 'settled' then
    raise exception 'Domanda già assegnata: usare la correzione tracciata' using errcode = '42501';
  end if;
  if now() < q.closes_at then
    raise exception 'La domanda non è ancora chiusa' using errcode = '42501';
  end if;
  if not (q.options ? p_correct) then
    raise exception 'Opzione non valida' using errcode = '22023';
  end if;

  update game.prediction_questions
     set status = 'settled', correct_option = p_correct,
         settled_at = now(), settled_by = (select auth.uid())
   where id = q.id;

  for r in
    select user_id from game.predictions
    where question_id = q.id and option = p_correct
  loop
    insert into game.point_transactions
      (user_id, amount, reason, source_type, source_id, idempotency_key)
    values
      (r.user_id, q.points, 'prediction_correct', 'prediction_question', q.id::text,
       'pred:' || q.id::text || ':' || r.user_id::text)
    on conflict (idempotency_key) do nothing;

    if found then
      awarded := awarded + 1;
    end if;
  end loop;

  perform security.log_event(
    'prediction.settled', 'prediction_question', q.id::text,
    jsonb_build_object('correct', p_correct, 'awarded', awarded)
  );

  return awarded;
end;
$$;

-- -------------------------------------------------------------
-- Letture: punti personali e classifica pubblica (solo nickname)
-- -------------------------------------------------------------
create or replace function game.my_points()
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(amount), 0)::bigint
  from game.point_transactions
  where user_id = (select auth.uid());
$$;

create or replace function game.leaderboard(p_limit integer default 50)
returns table (
  pos           bigint,
  nickname      text,
  class_year    smallint,
  class_section char,
  points        bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return query
  with totals as (
    select t.user_id, sum(t.amount)::bigint as pts
    from game.point_transactions t
    group by t.user_id
  )
  select
    row_number() over (order by tot.pts desc, p.nickname)::bigint,
    p.nickname,
    p.class_year,
    p.class_section,
    tot.pts
  from totals tot
  join core.profiles p on p.id = tot.user_id
  where p.nickname is not null
    and p.class_year is not null
    and p.account_status = 'active'
  order by tot.pts desc, p.nickname
  limit least(greatest(p_limit, 1), 100);
end;
$$;

-- -------------------------------------------------------------
-- RLS e grant
-- -------------------------------------------------------------
alter table game.point_transactions   enable row level security;
alter table game.prediction_questions enable row level security;
alter table game.predictions          enable row level security;

create policy ledger_read_own on game.point_transactions
  for select to authenticated using ((select auth.uid()) = user_id);
create policy ledger_read_admin on game.point_transactions
  for select to authenticated using ((select core.has_role('admin')));

create policy questions_read_public on game.prediction_questions
  for select to anon, authenticated
  using (status in ('open', 'closed', 'settled'));
create policy questions_staff_all on game.prediction_questions
  for all to authenticated
  using ((select core.is_staff())) with check ((select core.is_staff()));

create policy predictions_read_own on game.predictions
  for select to authenticated using ((select auth.uid()) = user_id);

revoke all on game.point_transactions from anon, authenticated;
grant select on game.point_transactions to authenticated;

grant select on game.prediction_questions to anon, authenticated;
grant insert, update, delete on game.prediction_questions to authenticated;

revoke all on game.predictions from anon, authenticated;
grant select on game.predictions to authenticated;

-- Le funzioni definer sono eseguibili solo dagli utenti previsti
revoke execute on function game.settle_question(uuid, text) from public, anon;
grant execute on function game.settle_question(uuid, text) to authenticated;
revoke execute on function game.submit_prediction(uuid, text) from public, anon;
grant execute on function game.submit_prediction(uuid, text) to authenticated;
revoke execute on function game.my_points() from public, anon;
grant execute on function game.my_points() to authenticated;
revoke execute on function game.leaderboard(integer) from public;
grant execute on function game.leaderboard(integer) to anon, authenticated;
