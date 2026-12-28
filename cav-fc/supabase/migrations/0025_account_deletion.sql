-- =============================================================
-- CAV-FC · Migrazione 0025 · Eliminazione dell'account
-- Due passaggi:
--  1. l'utente chiede l'eliminazione: l'account passa a 'deleted_pending',
--     le pubblicazioni e i consensi vengono revocati subito; può annullare;
--  2. un amministratore con MFA la esegue (irreversibile): i dati personali
--     vengono cancellati e l'account anonimizzato.
-- Perché anonimizzare invece di cancellare la riga di auth.users: il registro
-- punti e il registro di audit sono append-only e fanno riferimento all'utente.
-- Restano, senza nome né email: movimenti punti, registro audit, registro dei
-- consensi, segnalazioni. I tempi di conservazione sono DA DEFINIRE con il
-- titolare del trattamento: questa migrazione non attesta conformità al GDPR.
-- =============================================================

alter table core.profiles drop constraint profiles_account_status_check;
alter table core.profiles add constraint profiles_account_status_check
  check (account_status in ('active', 'suspended', 'deleted_pending', 'deleted'));

create table core.deletion_requests (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references core.profiles (id) on delete cascade,
  status       text not null default 'pending' check (status in ('pending','cancelled','completed')),
  requested_at timestamptz not null default now(),
  closed_at    timestamptz,
  completed_by uuid
);
create unique index deletion_requests_one_pending on core.deletion_requests (user_id) where status = 'pending';
alter table core.deletion_requests enable row level security;
revoke all on core.deletion_requests from anon, authenticated;

-- Il blocco sui campi protetti ammette il cambio di stato solo dalle funzioni di eliminazione;
-- un account anonimizzato non può più cambiare stato.
create or replace function core.protect_profile_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_class_ok  boolean := coalesce(current_setting('cav.class_assignment', true), '') = 'on';
  v_nick_ok   boolean := coalesce(current_setting('cav.nickname_assignment', true), '') = 'on';
  v_intent_ok boolean := coalesce(current_setting('cav.intent_assignment', true), '') = 'on';
  v_status_ok boolean := coalesce(current_setting('cav.status_assignment', true), '') = 'on';
begin
  if new.id is distinct from old.id then
    raise exception 'Campo protetto' using errcode = '42501';
  end if;
  if old.account_status = 'deleted' and new.account_status is distinct from old.account_status then
    raise exception 'Account eliminato: non può essere riattivato' using errcode = '42501';
  end if;
  if not core.has_role('admin') then
    if (new.class_year is distinct from old.class_year
        or new.class_section is distinct from old.class_section) and not v_class_ok then
      raise exception 'Campo protetto' using errcode = '42501';
    end if;
    if new.nickname is distinct from old.nickname and not v_nick_ok then
      raise exception 'Campo protetto' using errcode = '42501';
    end if;
    if (new.player_intent is distinct from old.player_intent
        or new.player_intent_at is distinct from old.player_intent_at) and not v_intent_ok then
      raise exception 'Campo protetto' using errcode = '42501';
    end if;
    if new.account_status is distinct from old.account_status and not v_status_ok then
      raise exception 'Campo protetto' using errcode = '42501';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

-- Unica eccezione al dominio istituzionale: il segnaposto di un account anonimizzato,
-- ammesso solo durante l'esecuzione dell'eliminazione.
create or replace function security.enforce_institutional_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE'
     and coalesce(current_setting('cav.account_erasure', true), '') = 'on'
     and new.email = 'deleted+' || new.id::text || '@deleted.invalid'
     and coalesce(new.email_change, '') = '' then
    return new;
  end if;

  if tg_op = 'INSERT' or new.email is distinct from old.email then
    if not coalesce(security.is_institutional_email(new.email), false) then
      raise exception 'Sono ammessi solo indirizzi istituzionali @lcavour.it' using errcode = '23514';
    end if;
  end if;

  if coalesce(new.email_change, '') <> ''
     and (tg_op = 'INSERT' or new.email_change is distinct from old.email_change)
     and not security.is_institutional_email(new.email_change) then
    raise exception 'Sono ammessi solo indirizzi istituzionali @lcavour.it' using errcode = '23514';
  end if;

  return new;
end;
$$;

create or replace function core.request_account_deletion(p_confirm text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_pid uuid;
begin
  if v_uid is null then raise exception 'Non autenticato' using errcode = '42501'; end if;
  if p_confirm is distinct from 'ELIMINA' then
    raise exception 'Scrivi ELIMINA per confermare' using errcode = '22023';
  end if;
  if core.has_role('admin') then
    raise exception 'Un amministratore deve prima farsi rimuovere il ruolo da un altro amministratore' using errcode = '42501';
  end if;
  if not exists (select 1 from core.profiles where id = v_uid and account_status = 'active') then
    raise exception 'Account non attivo' using errcode = '42501';
  end if;
  if (select count(*) from core.deletion_requests
       where user_id = v_uid and requested_at > now() - interval '24 hours') >= 3 then
    raise exception 'Troppe richieste: riprova domani' using errcode = '54000';
  end if;

  insert into core.deletion_requests (user_id) values (v_uid);

  -- Revoca immediata di ciò che è visibile ad altri
  for v_pid in select id from football.players where user_id = v_uid loop
    if exists (select 1 from football.player_profiles where player_id = v_pid and is_published) then
      insert into football.consent_log (user_id, kind, action, document_version)
      values (v_uid, 'publication', 'revoke', 'eliminazione-v1');
    end if;
    if exists (select 1 from football.player_profiles where player_id = v_pid and photo_consent_at is not null) then
      insert into football.consent_log (user_id, kind, action, document_version)
      values (v_uid, 'photo', 'revoke', 'eliminazione-v1');
    end if;
    update football.player_profiles
       set is_published = false, published_at = null, photo_consent_at = null, photo_path = null, updated_at = now()
     where player_id = v_pid;
  end loop;
  update community.email_outbox set status = 'cancelled' where user_id = v_uid and status = 'pending';

  perform set_config('cav.status_assignment', 'on', true);
  update core.profiles set account_status = 'deleted_pending' where id = v_uid;
  perform set_config('cav.status_assignment', '', true);

  perform security.log_event('account.deletion_requested', 'user', v_uid::text, '{}'::jsonb);
  perform community.notify_admins('Richiesta di eliminazione account', 'Esaminala nella console, scheda Eliminazioni.', v_uid);
end;
$$;

create or replace function core.cancel_account_deletion()
returns void language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'Non autenticato' using errcode = '42501'; end if;
  update core.deletion_requests set status = 'cancelled', closed_at = now()
   where user_id = v_uid and status = 'pending';
  if not found then raise exception 'Nessuna richiesta in attesa' using errcode = 'P0002'; end if;
  -- Torna attivo solo se era in attesa: una sospensione resta. Consensi e pubblicazione restano revocati.
  perform set_config('cav.status_assignment', 'on', true);
  update core.profiles set account_status = 'active' where id = v_uid and account_status = 'deleted_pending';
  perform set_config('cav.status_assignment', '', true);
  perform security.log_event('account.deletion_cancelled', 'user', v_uid::text, '{}'::jsonb);
end;
$$;

create or replace function core.my_deletion_request()
returns timestamptz language sql stable security definer set search_path = ''
as $$
  select requested_at from core.deletion_requests where user_id = (select auth.uid()) and status = 'pending';
$$;

create or replace function core.admin_list_deletion_requests()
returns table (id uuid, nickname text, class_label text, requested_at timestamptz, photo_paths text[])
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform core.require_admin_mfa();
  return query
  select d.id, p.nickname,
         case when p.class_year is null then null else p.class_year::text || p.class_section::text end,
         d.requested_at,
         coalesce((select array_agg(o.name) from storage.objects o
           where o.bucket_id = 'player-photos'
             and (o.owner_id = d.user_id::text
                  or split_part(o.name, '/', 1) in (select fp.id::text from football.players fp where fp.user_id = d.user_id))),
           '{}'::text[])
  from core.deletion_requests d
  join core.profiles p on p.id = d.user_id
  where d.status = 'pending'
  order by d.requested_at;
end;
$$;

-- Irreversibile
create or replace function core.admin_execute_account_deletion(p_request uuid, p_confirm text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_req core.deletion_requests;
  v_target uuid;
  v_pid uuid;
begin
  perform core.require_admin_mfa();
  if p_confirm is distinct from 'ELIMINA' then
    raise exception 'Scrivi ELIMINA per confermare' using errcode = '22023';
  end if;
  select * into v_req from core.deletion_requests where id = p_request for update;
  if not found or v_req.status <> 'pending' then
    raise exception 'Richiesta non trovata o già chiusa' using errcode = 'P0002';
  end if;
  v_target := v_req.user_id;
  if v_target = (select auth.uid()) then
    raise exception 'Non puoi eliminare il tuo account da qui' using errcode = '42501';
  end if;
  if exists (select 1 from core.user_roles where user_id = v_target and role = 'admin') then
    raise exception 'Rimuovi prima il ruolo di amministratore' using errcode = '42501';
  end if;
  -- I file si cancellano solo dall'API di Storage: devono essere già stati rimossi
  if exists (select 1 from storage.objects o
             where o.bucket_id = 'player-photos'
               and (o.owner_id = v_target::text
                    or split_part(o.name, '/', 1) in (select fp.id::text from football.players fp where fp.user_id = v_target))) then
    raise exception 'Rimuovi prima le fotografie dell''utente' using errcode = '42501';
  end if;

  for v_pid in select id from football.players where user_id = v_target loop
    delete from football.callups where player_id = v_pid;
    delete from football.player_profiles where player_id = v_pid;
    update football.players
       set user_id = null, display_name = 'Giocatore rimosso', bio = null, photo_path = null,
           photo_consent_at = null, is_active = false, publication_allowed = false
     where id = v_pid;
  end loop;

  delete from core.user_roles where user_id = v_target;
  delete from core.role_requests where user_id = v_target;
  delete from football.player_claims where user_id = v_target;
  delete from football.match_attendance where user_id = v_target;
  delete from game.predictions where user_id = v_target;
  delete from community.poll_votes where user_id = v_target;
  delete from community.mvp_votes where user_id = v_target;
  delete from community.notifications where user_id = v_target;
  delete from community.email_outbox where user_id = v_target;
  delete from community.notification_preferences where user_id = v_target;

  perform set_config('cav.status_assignment', 'on', true);
  perform set_config('cav.class_assignment', 'on', true);
  perform set_config('cav.nickname_assignment', 'on', true);
  perform set_config('cav.intent_assignment', 'on', true);
  update core.profiles
     set nickname = null, class_year = null, class_section = null, class_set_at = null,
         last_seen_at = null, player_intent = 'fan', player_intent_at = null, account_status = 'deleted'
   where id = v_target;

  delete from auth.identities where user_id = v_target;
  delete from auth.sessions where user_id = v_target;
  delete from auth.mfa_factors where user_id = v_target;
  delete from auth.one_time_tokens where user_id = v_target;

  perform set_config('cav.account_erasure', 'on', true);
  update auth.users
     set email = 'deleted+' || v_target::text || '@deleted.invalid',
         email_change = '', phone = null, encrypted_password = '',
         raw_user_meta_data = '{}'::jsonb, banned_until = 'infinity'::timestamptz, deleted_at = now()
   where id = v_target;
  perform set_config('cav.account_erasure', '', true);

  update core.deletion_requests set status = 'completed', closed_at = now(), completed_by = (select auth.uid())
   where id = p_request;
  perform security.log_event('account.deleted', 'user', v_target::text, jsonb_build_object('request', p_request));
end;
$$;

-- ---------- wrapper pubblici ----------
create or replace function public.request_account_deletion(p_confirm text) returns void
language sql set search_path = '' as $$ select core.request_account_deletion(p_confirm); $$;
create or replace function public.cancel_account_deletion() returns void
language sql set search_path = '' as $$ select core.cancel_account_deletion(); $$;
create or replace function public.my_deletion_request() returns timestamptz
language sql stable set search_path = '' as $$ select core.my_deletion_request(); $$;
create or replace function public.admin_list_deletion_requests()
returns table (id uuid, nickname text, class_label text, requested_at timestamptz, photo_paths text[])
language sql stable set search_path = '' as $$ select * from core.admin_list_deletion_requests(); $$;
create or replace function public.admin_execute_account_deletion(p_request uuid, p_confirm text) returns void
language sql set search_path = '' as $$ select core.admin_execute_account_deletion(p_request, p_confirm); $$;

grant usage on schema core to authenticated;
revoke all on function security.enforce_institutional_email() from public, anon, authenticated;
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig from pg_proc p
    where p.pronamespace::regnamespace::text in ('core','public')
      and p.proname in ('request_account_deletion','cancel_account_deletion','my_deletion_request',
        'admin_list_deletion_requests','admin_execute_account_deletion')
  loop
    execute format('revoke execute on function %s from public, anon', r.sig);
    execute format('grant execute on function %s to authenticated', r.sig);
  end loop;
end $$;
