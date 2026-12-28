-- =============================================================
-- CAV-FC · Migrazione 0009 · Presenze QR, rate limit, pronostici lato client
-- Stato: SCRITTA, NON ESEGUITA.
-- Decisione D-014 (PROPOSTA): token QR rotante ogni 60 s, validità 90 s,
-- codice di backup a 6 cifre, rate limit sui tentativi.
-- =============================================================

-- Regole dei punti configurabili (sezione 8.2). Modificabili solo via SQL di amministrazione.
create table if not exists game.point_rules (
  code        text primary key check (char_length(code) between 3 and 40),
  points      integer not null check (points between 0 and 1000),
  description text not null
);
revoke all on game.point_rules from anon, authenticated;

insert into game.point_rules (code, points, description)
values ('attendance_verified', 40, 'Presenza verificata alla partita')
on conflict (code) do nothing;

-- Rate limit a finestra fissa, riusabile da altre funzioni (login, reinvii, voti)
create table if not exists security.rate_limits (
  key          text primary key,
  window_start timestamptz not null,
  hits         integer not null default 0 check (hits >= 0)
);
alter table security.rate_limits enable row level security;
revoke all on security.rate_limits from anon, authenticated;

-- Restituisce false quando la chiave supera il limite nella finestra corrente.
-- Il tentativo viene contato anche se poi fallisce la validazione.
create or replace function security.consume_rate_limit(p_key text, p_max integer, p_window interval)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now  timestamptz := now();
  v_hits integer;
begin
  insert into security.rate_limits as r (key, window_start, hits)
  values (p_key, v_now, 1)
  on conflict (key) do update set
    window_start = case when r.window_start < v_now - p_window then v_now else r.window_start end,
    hits         = case when r.window_start < v_now - p_window then 1 else r.hits + 1 end
  returning hits into v_hits;

  return v_hits <= p_max;
end;
$$;

revoke execute on function security.consume_rate_limit(text, integer, interval) from public, anon, authenticated;

-- Il codice di backup viene salvato solo come hash, come il token
alter table football.checkin_tokens add column if not exists code_hash text;
create index if not exists checkin_tokens_code_idx
  on football.checkin_tokens (code_hash) where code_hash is not null;
create index if not exists checkin_tokens_match_idx
  on football.checkin_tokens (match_id, expires_at);

-- Emissione di un nuovo token (ruota quelli precedenti). Solo staff.
create or replace function football.issue_checkin(p_match uuid)
returns table (out_token text, out_code text, out_expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text;
  v_code  text;
  v_exp   timestamptz := now() + interval '90 seconds';
  m       football.matches;
begin
  if not core.is_staff() then
    raise exception 'Operazione riservata allo staff' using errcode = '42501';
  end if;

  select * into m from football.matches where id = p_match;
  if not found then
    raise exception 'Partita inesistente' using errcode = 'P0002';
  end if;
  if m.status in ('finished', 'postponed', 'cancelled')
     or now() < m.kickoff_at - interval '60 minutes'
     or now() > m.kickoff_at + interval '150 minutes' then
    raise exception 'Check-in non disponibile per questa partita' using errcode = '42501';
  end if;

  -- Rotazione: i token precedenti smettono di valere subito
  update football.checkin_tokens
     set expires_at = now()
   where match_id = p_match and expires_at > now();

  -- 64 caratteri esadecimali da due UUID v4 (122 bit casuali ciascuno)
  v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  -- Codice a 6 cifre derivato dai bit casuali di un UUID v4
  v_code := lpad(
    ((('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))::bit(32)::bigint) % 1000000)::text,
    6, '0');

  insert into football.checkin_tokens (match_id, token_hash, code_hash, expires_at, created_by)
  values (
    p_match,
    encode(sha256(convert_to(v_token, 'UTF8')), 'hex'),
    encode(sha256(convert_to(v_code, 'UTF8')), 'hex'),
    v_exp,
    (select auth.uid())
  );

  return query select v_token, v_code, v_exp;
end;
$$;

-- Registrazione presenza: token QR oppure codice di backup. Una per utente e partita.
create or replace function football.check_in(p_token text, p_code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  t        football.checkin_tokens;
  m        football.matches;
  v_points integer;
begin
  if v_uid is null then
    raise exception 'Non autenticato' using errcode = '42501';
  end if;
  if not core.has_class(v_uid) then
    raise exception 'Completa prima la classe' using errcode = '42501';
  end if;
  -- Conta anche i tentativi falliti: limita la forza bruta sul codice a 6 cifre
  if not security.consume_rate_limit('checkin:' || v_uid::text, 10, interval '10 minutes') then
    raise exception 'Troppi tentativi. Riprova tra qualche minuto.' using errcode = '53400';
  end if;
  if (p_token is null) = (p_code is null) then
    raise exception 'Usa il QR oppure il codice, non entrambi' using errcode = '22023';
  end if;

  select * into t
  from football.checkin_tokens
  where expires_at > now()
    and (
      (p_token is not null and token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex'))
      or (p_code is not null and code_hash = encode(sha256(convert_to(p_code, 'UTF8')), 'hex'))
    )
  order by created_at desc
  limit 1;

  if not found then
    raise exception 'Codice non valido o scaduto' using errcode = '22023';
  end if;

  select * into m from football.matches where id = t.match_id;
  if m.status = 'cancelled'
     or now() < m.kickoff_at - interval '60 minutes'
     or now() > m.kickoff_at + interval '150 minutes' then
    raise exception 'Il check-in non è aperto per questa partita' using errcode = '42501';
  end if;

  insert into football.match_attendance (match_id, user_id, token_id, method)
  values (t.match_id, v_uid, t.id, case when p_token is not null then 'qr' else 'code' end)
  on conflict (match_id, user_id) do nothing;

  if not found then
    raise exception 'Presenza già registrata per questa partita' using errcode = '23505';
  end if;

  select pr.points into v_points from game.point_rules pr where pr.code = 'attendance_verified';

  insert into game.point_transactions (user_id, amount, reason, source_type, source_id, idempotency_key)
  values (v_uid, v_points, 'attendance_verified', 'match', t.match_id::text,
          'att:' || t.match_id::text || ':' || v_uid::text)
  on conflict (idempotency_key) do nothing;

  return t.match_id;
end;
$$;

-- Annullamento tracciato di una presenza con storno compensativo dei punti
create or replace function football.void_attendance(p_match uuid, p_user uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_original integer;
begin
  if not core.is_staff() then
    raise exception 'Operazione riservata allo staff' using errcode = '42501';
  end if;
  if p_reason is null or char_length(trim(p_reason)) < 3 then
    raise exception 'Indica il motivo dell’annullamento' using errcode = '22023';
  end if;

  update football.match_attendance
     set voided_at = now(), voided_by = (select auth.uid()), void_reason = trim(p_reason)
   where match_id = p_match and user_id = p_user and voided_at is null;
  if not found then
    raise exception 'Presenza non trovata o già annullata' using errcode = 'P0002';
  end if;

  select tx.amount into v_original
  from game.point_transactions tx
  where tx.idempotency_key = 'att:' || p_match::text || ':' || p_user::text;

  if v_original is not null then
    insert into game.point_transactions (user_id, amount, reason, source_type, source_id, idempotency_key)
    values (p_user, -v_original, 'attendance_voided', 'match', p_match::text,
            'att-void:' || p_match::text || ':' || p_user::text)
    on conflict (idempotency_key) do nothing;
  end if;

  perform security.log_event(
    'attendance.voided', 'match', p_match::text,
    jsonb_build_object('user', p_user, 'reason', trim(p_reason))
  );
end;
$$;

-- Creazione di una domanda di pronostico (staff). Chiusura prima del calcio d'inizio.
create or replace function game.create_prediction_question(
  p_match uuid, p_prompt text, p_options jsonb, p_points integer, p_closes_at timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id      uuid;
  v_kickoff timestamptz;
begin
  if not core.is_staff() then
    raise exception 'Operazione riservata allo staff' using errcode = '42501';
  end if;
  select kickoff_at into v_kickoff from football.matches where id = p_match;
  if not found then
    raise exception 'Partita inesistente' using errcode = 'P0002';
  end if;
  if p_closes_at <= now() or p_closes_at > v_kickoff then
    raise exception 'La chiusura deve essere futura e precedere il calcio d’inizio' using errcode = '22023';
  end if;

  insert into game.prediction_questions
    (match_id, prompt, options, points, closes_at, status, created_by)
  values
    (p_match, p_prompt, p_options, p_points, p_closes_at, 'open', (select auth.uid()))
  returning id into v_id;

  perform security.log_event('prediction.created', 'prediction_question', v_id::text,
    jsonb_build_object('match', p_match));
  return v_id;
end;
$$;

-- -------------------------------------------------------------
-- Lettura per l'interfaccia dei pronostici, con la risposta dell'utente
-- -------------------------------------------------------------
create or replace function public.open_questions()
returns table (
  question_id    uuid,
  match_id       uuid,
  prompt         text,
  options        jsonb,
  points         integer,
  closes_at      timestamptz,
  status         game.question_status,
  correct_option text,
  my_option      text
)
language sql
stable
security invoker
set search_path = ''
as $$
  select q.id, q.match_id, q.prompt, q.options, q.points, q.closes_at,
         q.status, q.correct_option, p.option
  from game.prediction_questions q
  left join game.predictions p
    on p.question_id = q.id and p.user_id = (select auth.uid())
  where q.status in ('open', 'closed', 'settled')
    and q.closes_at > now() - interval '1 day'
  order by q.closes_at;
$$;

create or replace function public.my_roles()
returns text[]
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(array_agg(r.role::text), '{}'::text[])
  from core.user_roles r
  where r.user_id = (select auth.uid());
$$;

create or replace function public.create_prediction_question(
  p_match uuid, p_prompt text, p_options jsonb, p_points integer, p_closes_at timestamptz
)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select game.create_prediction_question(p_match, p_prompt, p_options, p_points, p_closes_at);
$$;

create or replace function public.issue_checkin(p_match uuid)
returns table (out_token text, out_code text, out_expires_at timestamptz)
language sql
security invoker
set search_path = ''
as $$
  select * from football.issue_checkin(p_match);
$$;

create or replace function public.check_in(p_token text, p_code text)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select football.check_in(p_token, p_code);
$$;

create or replace function public.void_attendance(p_match uuid, p_user uuid, p_reason text)
returns void
language sql
security invoker
set search_path = ''
as $$
  select football.void_attendance(p_match, p_user, p_reason);
$$;

-- -------------------------------------------------------------
-- Grant: solo utenti autenticati; le funzioni verificano il ruolo al loro interno
-- -------------------------------------------------------------
grant usage on schema game to authenticated;

revoke all on function football.issue_checkin(uuid) from public, anon;
grant execute on function football.issue_checkin(uuid) to authenticated;
revoke all on function football.check_in(text, text) from public, anon;
grant execute on function football.check_in(text, text) to authenticated;
revoke all on function football.void_attendance(uuid, uuid, text) from public, anon;
grant execute on function football.void_attendance(uuid, uuid, text) to authenticated;
revoke all on function game.create_prediction_question(uuid, text, jsonb, integer, timestamptz) from public, anon;
grant execute on function game.create_prediction_question(uuid, text, jsonb, integer, timestamptz) to authenticated;

revoke all on function public.open_questions() from public, anon;
grant execute on function public.open_questions() to authenticated;
revoke all on function public.my_roles() from public, anon;
grant execute on function public.my_roles() to authenticated;
revoke all on function public.create_prediction_question(uuid, text, jsonb, integer, timestamptz) from public, anon;
grant execute on function public.create_prediction_question(uuid, text, jsonb, integer, timestamptz) to authenticated;
revoke all on function public.issue_checkin(uuid) from public, anon;
grant execute on function public.issue_checkin(uuid) to authenticated;
revoke all on function public.check_in(text, text) from public, anon;
grant execute on function public.check_in(text, text) to authenticated;
revoke all on function public.void_attendance(uuid, uuid, text) from public, anon;
grant execute on function public.void_attendance(uuid, uuid, text) to authenticated;
