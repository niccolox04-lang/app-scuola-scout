-- =============================================================
-- CAV-FC · Migrazione 0002 · Audit log append-only e helper di staff
-- Stato: SCRITTA, NON ESEGUITA.
-- =============================================================

-- Verifica "staff" (gestore squadra o admin)
create or replace function core.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from core.user_roles
    where user_id = (select auth.uid())
      and role in ('team_manager', 'admin')
  );
$$;

-- Registro eventi sensibili (sezione 15.6). Nessuna password, token o segreto.
create table if not exists security.audit_log (
  id           bigint generated always as identity primary key,
  occurred_at  timestamptz not null default now(),
  actor_id     uuid references auth.users (id) on delete set null,
  action       text not null check (char_length(action) between 1 and 80),
  entity_type  text not null check (char_length(entity_type) between 1 and 40),
  entity_id    text,
  details      jsonb not null default '{}'::jsonb,
  constraint details_is_object check (jsonb_typeof(details) = 'object')
);

create index if not exists audit_occurred_idx on security.audit_log (occurred_at);
create index if not exists audit_entity_idx on security.audit_log (entity_type, entity_id);

-- Append-only: blocca UPDATE, DELETE e TRUNCATE anche per i ruoli di servizio applicativi
create or replace function security.block_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Il registro di audit è append-only' using errcode = '42501';
end;
$$;

create trigger audit_no_update
  before update or delete on security.audit_log
  for each row execute function security.block_mutation();

create trigger audit_no_truncate
  before truncate on security.audit_log
  for each statement execute function security.block_mutation();

-- Funzione interna per scrivere eventi (non esposta ai client)
create or replace function security.log_event(
  p_action      text,
  p_entity_type text,
  p_entity_id   text,
  p_details     jsonb default '{}'::jsonb
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into security.audit_log (actor_id, action, entity_type, entity_id, details)
  values ((select auth.uid()), p_action, p_entity_type, p_entity_id, coalesce(p_details, '{}'::jsonb));
$$;

revoke execute on function security.log_event(text, text, text, jsonb) from public, anon, authenticated;

alter table security.audit_log enable row level security;
revoke all on security.audit_log from anon, authenticated;
grant select on security.audit_log to authenticated;

create policy audit_select_admin on security.audit_log
  for select to authenticated
  using ((select core.has_role('admin')));
