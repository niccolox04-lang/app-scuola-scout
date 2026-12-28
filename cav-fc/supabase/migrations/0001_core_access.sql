-- =============================================================
-- CAV-FC · Migrazione 0001 · Accesso, profili e ruoli
-- Stato: SCRITTA, NON ESEGUITA. Da applicare solo su progetto di test.
-- Decisioni: D-001, D-002, D-005, D-006, D-007, D-008, D-009
-- =============================================================

create extension if not exists pgcrypto;

create schema if not exists core;
create schema if not exists security;
create schema if not exists auth_hooks;

-- -------------------------------------------------------------
-- 1. Validazione del dominio istituzionale (D-001, D-006)
-- -------------------------------------------------------------
create or replace function security.is_institutional_email(p_email text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select
    p_email is not null
    and p_email !~ '\s'
    and (length(p_email) - length(replace(p_email, '@', ''))) = 1
    and position('@' in p_email) > 1
    and lower(split_part(p_email, '@', 2)) = 'lcavour.it';
$$;

-- -------------------------------------------------------------
-- 2. Hook Auth "Before User Created" (D-005, D-007)
--    Da abilitare nel dashboard: Authentication > Hooks > Before User Created
-- -------------------------------------------------------------
create or replace function auth_hooks.before_user_created(event jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := event -> 'user' ->> 'email';
begin
  if not security.is_institutional_email(v_email) then
    -- Messaggio generico: non rivela se l'indirizzo esiste già (D-007)
    return jsonb_build_object(
      'error', jsonb_build_object(
        'http_code', 403,
        'message', 'Per registrarti usa il tuo indirizzo istituzionale @lcavour.it.'
      )
    );
  end if;
  return '{}'::jsonb;
end;
$$;

revoke execute on function auth_hooks.before_user_created(jsonb) from public, anon, authenticated;
grant execute on function auth_hooks.before_user_created(jsonb) to supabase_auth_admin;
grant usage on schema auth_hooks to supabase_auth_admin;

-- -------------------------------------------------------------
-- 3. Profili (core.profiles)
-- -------------------------------------------------------------
create table if not exists core.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  nickname    text unique check (nickname ~ '^[A-Za-z0-9_]{3,20}$'),
  class_year  smallint check (class_year between 1 and 5),
  class_section char(1) check (class_section ~ '^[A-H]$'),
  class_set_at timestamptz,
  account_status text not null default 'active'
              check (account_status in ('active', 'suspended', 'deleted_pending')),
  privacy_policy_version text,
  terms_version text,
  consents_accepted_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  last_seen_at timestamptz,
  -- La classe è completa o assente, mai parziale
  constraint class_complete check (
    (class_year is null and class_section is null)
    or (class_year is not null and class_section is not null)
  )
);

create index if not exists profiles_class_idx on core.profiles (class_year, class_section);

-- -------------------------------------------------------------
-- 4. Ruoli (core.user_roles) separati dal profilo (D-008)
-- -------------------------------------------------------------
create type core.app_role as enum ('member', 'team_manager', 'admin');

create table if not exists core.user_roles (
  user_id    uuid not null references auth.users (id) on delete cascade,
  role       core.app_role not null,
  granted_by uuid references auth.users (id),
  granted_at timestamptz not null default now(),
  primary key (user_id, role)
);

-- Funzione di verifica del ruolo: security definer, search_path fissato
create or replace function core.has_role(p_role core.app_role)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from core.user_roles
    where user_id = (select auth.uid()) and role = p_role
  );
$$;

-- -------------------------------------------------------------
-- 5. Creazione automatica del profilo alla conferma (membership base)
-- -------------------------------------------------------------
create or replace function core.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into core.profiles (id) values (new.id);
  insert into core.user_roles (user_id, role) values (new.id, 'member');
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function core.handle_new_user();

-- -------------------------------------------------------------
-- 6. Impostazione della classe, una sola volta (D-009)
-- -------------------------------------------------------------
create or replace function core.set_my_class(p_year smallint, p_section char)
returns core.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile core.profiles;
begin
  if (select auth.uid()) is null then
    raise exception 'Non autenticato' using errcode = '42501';
  end if;

  select * into v_profile from core.profiles where id = (select auth.uid()) for update;

  if v_profile.class_year is not null then
    raise exception 'La classe è già impostata. Per modificarla contatta la segreteria.'
      using errcode = '42501';
  end if;

  -- Flag transazionale: consente questo unico percorso di impostazione classe
  perform set_config('cav.class_assignment', 'on', true);

  update core.profiles
     set class_year = p_year,
         class_section = p_section,
         class_set_at = now(),
         updated_at = now()
   where id = (select auth.uid())
   returning * into v_profile;

  return v_profile;
end;
$$;

revoke execute on function core.set_my_class(smallint, char) from public, anon;
grant execute on function core.set_my_class(smallint, char) to authenticated;

-- -------------------------------------------------------------
-- 7. Protezione dei campi sensibili: nessun aggiornamento diretto
--    di classe o ruolo da parte dell'utente (D-008, D-009)
-- -------------------------------------------------------------
create or replace function core.protect_profile_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.id is distinct from old.id then
    raise exception 'Campo protetto' using errcode = '42501';
  end if;
  if not core.has_role('admin') then
    if (new.class_year is distinct from old.class_year
        or new.class_section is distinct from old.class_section)
       and coalesce(current_setting('cav.class_assignment', true), '') <> 'on' then
      raise exception 'Campo protetto' using errcode = '42501';
    end if;
    if new.account_status is distinct from old.account_status then
      raise exception 'Campo protetto' using errcode = '42501';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists profiles_protect on core.profiles;
create trigger profiles_protect
  before update on core.profiles
  for each row execute function core.protect_profile_fields();

-- -------------------------------------------------------------
-- 8. Row Level Security
-- -------------------------------------------------------------
alter table core.profiles   enable row level security;
alter table core.user_roles enable row level security;

-- Profili: ciascuno legge e modifica solo il proprio.
-- Lettura pubblica limitata a nickname e classe avverrà tramite vista dedicata (Fase 3).
create policy profiles_select_own on core.profiles
  for select to authenticated
  using ((select auth.uid()) = id);

create policy profiles_select_admin on core.profiles
  for select to authenticated
  using ((select core.has_role('admin')));

create policy profiles_update_own on core.profiles
  for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

create policy profiles_update_admin on core.profiles
  for update to authenticated
  using ((select core.has_role('admin')))
  with check ((select core.has_role('admin')));

-- Ruoli: lettura del proprio ruolo; nessuna scrittura da client.
create policy roles_select_own on core.user_roles
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy roles_select_admin on core.user_roles
  for select to authenticated
  using ((select core.has_role('admin')));

-- Nessuna policy di INSERT/UPDATE/DELETE su user_roles per authenticated:
-- le assegnazioni avvengono solo via funzioni amministrative (Fase 5).

-- Permessi di base: il client non ottiene privilegi di scrittura sui ruoli.
revoke all on core.user_roles from anon, authenticated;
grant select on core.user_roles to authenticated;
revoke all on core.profiles from anon;
grant select, update on core.profiles to authenticated;

-- Il trigger che inserisce i ruoli gira come definer: nessun permesso aggiuntivo al client.
-- =============================================================
-- Fine migrazione 0001
-- =============================================================
-- Revisione: impostazione classe via flag transazionale 'cav.class_assignment'
-- (set_my_class è l'unico percorso che lo attiva). Corregge il blocco non
-- voluto della prima bozza. Test da eseguire: DB-10 in docs/04-test-plan.md.
