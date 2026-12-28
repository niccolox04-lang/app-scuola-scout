-- =============================================================
-- CAV-FC · Migrazione 0011 · Formazioni, console admin con MFA, ultimo accesso
-- Stato: SCRITTA, NON ESEGUITA.
-- Decisioni: D-018 (voto MVP solo ai giocatori schierati),
--            D-019 (azioni admin richiedono MFA di livello aal2),
--            D-020 (l'elenco utenti non mostra email).
-- =============================================================

-- -------------------------------------------------------------
-- Formazioni
-- -------------------------------------------------------------
create table football.lineups (
  match_id   uuid not null references football.matches (id) on delete cascade,
  player_id  uuid not null references football.players (id) on delete cascade,
  primary key (match_id, player_id)
);

alter table football.lineups enable row level security;
create policy lineups_read on football.lineups
  for select to anon, authenticated using (true);
grant select on football.lineups to anon, authenticated;

create or replace function football.set_lineup(p_match uuid, p_players uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer := coalesce(cardinality(p_players), 0);
begin
  if not core.is_staff() then
    raise exception 'Operazione riservata allo staff' using errcode = '42501';
  end if;
  if not exists (select 1 from football.matches where id = p_match and status <> 'cancelled') then
    raise exception 'Partita non disponibile' using errcode = 'P0002';
  end if;
  if v_count < 1 or v_count > 40 then
    raise exception 'La formazione deve contenere tra 1 e 40 giocatori' using errcode = '22023';
  end if;
  if v_count <> (select count(distinct x) from unnest(p_players) x) then
    raise exception 'Giocatori duplicati nella formazione' using errcode = '22023';
  end if;
  if exists (
    select 1 from unnest(p_players) x
    where not exists (select 1 from football.players p where p.id = x and p.is_active)
  ) then
    raise exception 'Giocatore non valido' using errcode = '22023';
  end if;

  delete from football.lineups where match_id = p_match;
  insert into football.lineups (match_id, player_id)
  select p_match, x from unnest(p_players) x;

  perform security.log_event('lineup.set', 'match', p_match::text,
    jsonb_build_object('count', v_count));
end;
$$;

-- Il voto MVP richiede che il giocatore sia nella formazione registrata (D-018).
create or replace function community.cast_mvp_vote(p_match uuid, p_player uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  m football.matches;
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
  if not exists (
    select 1 from football.lineups l
    join football.players p on p.id = l.player_id
    where l.match_id = p_match and l.player_id = p_player and p.is_active
  ) then
    raise exception 'Il giocatore non risulta schierato in questa partita' using errcode = '22023';
  end if;

  begin
    insert into community.mvp_votes (match_id, user_id, player_id)
    values (p_match, (select auth.uid()), p_player);
  exception when unique_violation then
    raise exception 'Hai già votato per questa partita' using errcode = '23505';
  end;
end;
$$;

-- -------------------------------------------------------------
-- MFA obbligatoria per le azioni amministrative (D-019)
-- Richiede ruolo admin e sessione con livello aal2 (TOTP verificato).
-- -------------------------------------------------------------
create or replace function core.require_admin_mfa()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not core.has_role('admin') then
    raise exception 'Operazione riservata agli amministratori' using errcode = '42501';
  end if;
  if coalesce((select auth.jwt()) ->> 'aal', '') <> 'aal2' then
    raise exception 'Verifica a due fattori richiesta' using errcode = '42501';
  end if;
end;
$$;

revoke execute on function core.require_admin_mfa() from public, anon, authenticated;

-- Ultimo accesso: aggiornato dal client all'apertura dell'app
create or replace function core.touch_last_seen()
returns void
language sql
security definer
set search_path = ''
as $$
  update core.profiles set last_seen_at = now() where id = (select auth.uid());
$$;

-- -------------------------------------------------------------
-- Admin: panoramica e utenti
-- -------------------------------------------------------------
create or replace function core.admin_overview()
returns table (
  users_total bigint, active_7d bigint, predictions_total bigint,
  attendances_total bigint, matches_finished bigint, open_reports bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform core.require_admin_mfa();
  return query select
    (select count(*) from core.profiles),
    (select count(*) from core.profiles where last_seen_at > now() - interval '7 days'),
    (select count(*) from game.predictions),
    (select count(*) from football.match_attendance where voided_at is null),
    (select count(*) from football.matches where status = 'finished'),
    (select count(*) from community.reports where status = 'open');
end;
$$;

-- Elenco utenti senza email (D-020). Ricerca per nickname con escape dei caratteri jolly.
create or replace function core.admin_list_users(p_search text, p_limit integer, p_offset integer)
returns table (
  user_id uuid, nickname text, class_year smallint, class_section char,
  account_status text, roles text[], created_at timestamptz, last_seen_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_pattern text;
begin
  perform core.require_admin_mfa();
  v_pattern := '%' || replace(replace(replace(coalesce(p_search, ''), '\', '\\'), '%', '\%'), '_', '\_') || '%';

  return query
  select p.id, p.nickname, p.class_year, p.class_section, p.account_status,
         coalesce((select array_agg(r.role::text order by r.role::text)
                   from core.user_roles r where r.user_id = p.id), '{}'::text[]),
         p.created_at, p.last_seen_at
  from core.profiles p
  where coalesce(p.nickname, '') ilike v_pattern
  order by p.created_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 100)
  offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

-- Sospensione: blocca il login (auth.users.banned_until) e le funzioni (account_status)
create or replace function core.admin_set_status(p_user uuid, p_status text, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform core.require_admin_mfa();

  if p_status not in ('active', 'suspended') then
    raise exception 'Stato non valido' using errcode = '22023';
  end if;
  if p_user = (select auth.uid()) then
    raise exception 'Non puoi modificare il tuo stesso account' using errcode = '42501';
  end if;
  if p_reason is null or char_length(trim(p_reason)) < 3 then
    raise exception 'Indica il motivo' using errcode = '22023';
  end if;
  if not exists (select 1 from core.profiles where id = p_user) then
    raise exception 'Utente inesistente' using errcode = 'P0002';
  end if;
  if p_status = 'suspended' and exists (
    select 1 from core.user_roles where user_id = p_user and role = 'admin'
  ) then
    raise exception 'Non è possibile sospendere un altro amministratore' using errcode = '42501';
  end if;

  update core.profiles set account_status = p_status where id = p_user;
  update auth.users
     set banned_until = case when p_status = 'suspended' then 'infinity'::timestamptz else null end
   where id = p_user;

  perform security.log_event('user.status_changed', 'user', p_user::text,
    jsonb_build_object('to', p_status, 'reason', trim(p_reason)));
end;
$$;

-- Assegnazione di team_manager e admin. Il ruolo member è di base e non si rimuove.
create or replace function core.admin_set_role(p_user uuid, p_role core.app_role, p_grant boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform core.require_admin_mfa();

  if p_role not in ('team_manager', 'admin') then
    raise exception 'Ruolo non assegnabile' using errcode = '22023';
  end if;
  if not exists (select 1 from core.profiles where id = p_user) then
    raise exception 'Utente inesistente' using errcode = 'P0002';
  end if;

  if p_grant then
    insert into core.user_roles (user_id, role, granted_by)
    values (p_user, p_role, (select auth.uid()))
    on conflict do nothing;
  else
    if p_role = 'admin' and p_user = (select auth.uid()) then
      raise exception 'Non puoi rimuovere il tuo ruolo di amministratore' using errcode = '42501';
    end if;
    if p_role = 'admin' and (select count(*) from core.user_roles where role = 'admin') <= 1 then
      raise exception 'Deve restare almeno un amministratore' using errcode = '42501';
    end if;
    delete from core.user_roles where user_id = p_user and role = p_role;
  end if;

  perform security.log_event(
    case when p_grant then 'role.granted' else 'role.revoked' end,
    'user', p_user::text, jsonb_build_object('role', p_role::text));
end;
$$;

-- -------------------------------------------------------------
-- Admin: punti, segnalazioni, audit
-- -------------------------------------------------------------
create or replace function game.admin_list_point_rules()
returns table (code text, points integer, description text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform core.require_admin_mfa();
  return query select pr.code, pr.points, pr.description
               from game.point_rules pr order by pr.code;
end;
$$;

-- Modifica di una regola: vale per le assegnazioni future, non modifica il passato.
create or replace function game.admin_set_point_rule(p_code text, p_points integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform core.require_admin_mfa();
  if p_points is null or p_points < 0 or p_points > 1000 then
    raise exception 'Punteggio fuori intervallo (0–1000)' using errcode = '22023';
  end if;
  update game.point_rules set points = p_points where code = p_code;
  if not found then
    raise exception 'Regola inesistente' using errcode = 'P0002';
  end if;
  perform security.log_event('points.rule_changed', 'point_rule', p_code,
    jsonb_build_object('points', p_points));
end;
$$;

create or replace function community.admin_list_reports(p_status text)
returns table (id uuid, target_type text, target_id text, reason text, status text, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform core.require_admin_mfa();
  return query select r.id, r.target_type, r.target_id, r.reason, r.status::text, r.created_at
               from community.reports r
               where p_status is null or r.status::text = p_status
               order by r.created_at desc
               limit 100;
end;
$$;

create or replace function community.admin_set_report_status(p_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform core.require_admin_mfa();
  if p_status not in ('reviewed', 'dismissed', 'actioned') then
    raise exception 'Stato non valido' using errcode = '22023';
  end if;
  update community.reports
     set status = p_status::community.report_status,
         handled_by = (select auth.uid()),
         handled_at = now()
   where id = p_id;
  if not found then
    raise exception 'Segnalazione inesistente' using errcode = 'P0002';
  end if;
  perform security.log_event('report.handled', 'report', p_id::text,
    jsonb_build_object('status', p_status));
end;
$$;

create or replace function security.admin_audit_log(p_limit integer, p_offset integer)
returns table (
  occurred_at timestamptz, action text, entity_type text, entity_id text,
  actor_nickname text, details jsonb
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform core.require_admin_mfa();
  return query
  select a.occurred_at, a.action, a.entity_type, a.entity_id, p.nickname, a.details
  from security.audit_log a
  left join core.profiles p on p.id = a.actor_id
  order by a.occurred_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 100)
  offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

-- -------------------------------------------------------------
-- Wrapper pubblici
-- -------------------------------------------------------------
create or replace function public.touch_last_seen()
returns void language sql security invoker set search_path = ''
as $$ select core.touch_last_seen(); $$;

create or replace function public.admin_overview()
returns table (users_total bigint, active_7d bigint, predictions_total bigint,
  attendances_total bigint, matches_finished bigint, open_reports bigint)
language sql security invoker set search_path = ''
as $$ select * from core.admin_overview(); $$;

create or replace function public.admin_list_users(p_search text, p_limit integer, p_offset integer)
returns table (user_id uuid, nickname text, class_year smallint, class_section char,
  account_status text, roles text[], created_at timestamptz, last_seen_at timestamptz)
language sql security invoker set search_path = ''
as $$ select * from core.admin_list_users(p_search, p_limit, p_offset); $$;

create or replace function public.admin_set_status(p_user uuid, p_status text, p_reason text)
returns void language sql security invoker set search_path = ''
as $$ select core.admin_set_status(p_user, p_status, p_reason); $$;

create or replace function public.admin_set_role(p_user uuid, p_role text, p_grant boolean)
returns void language sql security invoker set search_path = ''
as $$ select core.admin_set_role(p_user, p_role::core.app_role, p_grant); $$;

create or replace function public.admin_list_point_rules()
returns table (code text, points integer, description text)
language sql security invoker set search_path = ''
as $$ select * from game.admin_list_point_rules(); $$;

create or replace function public.admin_set_point_rule(p_code text, p_points integer)
returns void language sql security invoker set search_path = ''
as $$ select game.admin_set_point_rule(p_code, p_points); $$;

create or replace function public.admin_list_reports(p_status text)
returns table (id uuid, target_type text, target_id text, reason text, status text, created_at timestamptz)
language sql security invoker set search_path = ''
as $$ select * from community.admin_list_reports(p_status); $$;

create or replace function public.admin_set_report_status(p_id uuid, p_status text)
returns void language sql security invoker set search_path = ''
as $$ select community.admin_set_report_status(p_id, p_status); $$;

create or replace function public.admin_audit_log(p_limit integer, p_offset integer)
returns table (occurred_at timestamptz, action text, entity_type text, entity_id text,
  actor_nickname text, details jsonb)
language sql security invoker set search_path = ''
as $$ select * from security.admin_audit_log(p_limit, p_offset); $$;

create or replace function public.set_lineup(p_match uuid, p_players uuid[])
returns void language sql security invoker set search_path = ''
as $$ select football.set_lineup(p_match, p_players); $$;

create or replace function public.match_lineup(p_match uuid)
returns table (player_id uuid, display_name text, shirt_number smallint)
language sql stable security invoker set search_path = ''
as $$
  select p.id, p.display_name, p.shirt_number
  from football.lineups l
  join football.players p on p.id = l.player_id
  where l.match_id = p_match
  order by p.shirt_number nulls last, p.display_name;
$$;

-- -------------------------------------------------------------
-- Grant
-- -------------------------------------------------------------
grant usage on schema security to authenticated;
grant usage on schema community to authenticated;

grant execute on function core.touch_last_seen() to authenticated;
grant execute on function core.admin_overview() to authenticated;
grant execute on function core.admin_list_users(text, integer, integer) to authenticated;
grant execute on function core.admin_set_status(uuid, text, text) to authenticated;
grant execute on function core.admin_set_role(uuid, core.app_role, boolean) to authenticated;
grant execute on function game.admin_list_point_rules() to authenticated;
grant execute on function game.admin_set_point_rule(text, integer) to authenticated;
grant execute on function community.admin_list_reports(text) to authenticated;
grant execute on function community.admin_set_report_status(uuid, text) to authenticated;
grant execute on function security.admin_audit_log(integer, integer) to authenticated;
grant execute on function football.set_lineup(uuid, uuid[]) to authenticated;

revoke all on function public.touch_last_seen() from public, anon;
grant execute on function public.touch_last_seen() to authenticated;
revoke all on function public.admin_overview() from public, anon;
grant execute on function public.admin_overview() to authenticated;
revoke all on function public.admin_list_users(text, integer, integer) from public, anon;
grant execute on function public.admin_list_users(text, integer, integer) to authenticated;
revoke all on function public.admin_set_status(uuid, text, text) from public, anon;
grant execute on function public.admin_set_status(uuid, text, text) to authenticated;
revoke all on function public.admin_set_role(uuid, text, boolean) from public, anon;
grant execute on function public.admin_set_role(uuid, text, boolean) to authenticated;
revoke all on function public.admin_list_point_rules() from public, anon;
grant execute on function public.admin_list_point_rules() to authenticated;
revoke all on function public.admin_set_point_rule(text, integer) from public, anon;
grant execute on function public.admin_set_point_rule(text, integer) to authenticated;
revoke all on function public.admin_list_reports(text) from public, anon;
grant execute on function public.admin_list_reports(text) to authenticated;
revoke all on function public.admin_set_report_status(uuid, text) from public, anon;
grant execute on function public.admin_set_report_status(uuid, text) to authenticated;
revoke all on function public.admin_audit_log(integer, integer) from public, anon;
grant execute on function public.admin_audit_log(integer, integer) to authenticated;
revoke all on function public.set_lineup(uuid, uuid[]) from public, anon;
grant execute on function public.set_lineup(uuid, uuid[]) to authenticated;
grant execute on function public.match_lineup(uuid) to anon, authenticated;
