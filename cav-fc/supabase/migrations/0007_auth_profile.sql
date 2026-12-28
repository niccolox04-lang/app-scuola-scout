-- =============================================================
-- CAV-FC · Migrazione 0007 · Consensi alla registrazione e profilo corrente
-- Stato: SCRITTA, NON ESEGUITA.
-- Sostituisce core.handle_new_user (definito in 0001) per registrare
-- le versioni di informativa e termini accettate al momento della registrazione.
-- =============================================================

-- Le versioni arrivano dal client nei metadati: si accettano solo nel formato previsto.
create or replace function core.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_privacy text := new.raw_user_meta_data ->> 'privacy_policy_version';
  v_terms   text := new.raw_user_meta_data ->> 'terms_version';
begin
  v_privacy := case
    when v_privacy ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}(-v[0-9]{1,3})?$' then v_privacy
    else null end;
  v_terms := case
    when v_terms ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}(-v[0-9]{1,3})?$' then v_terms
    else null end;

  insert into core.profiles (id, privacy_policy_version, terms_version, consents_accepted_at)
  values (
    new.id,
    v_privacy,
    v_terms,
    case when v_privacy is not null and v_terms is not null then now() end
  );

  insert into core.user_roles (user_id, role) values (new.id, 'member');
  return new;
end;
$$;

-- Profilo dell'utente corrente (solo i campi necessari all'interfaccia)
create or replace function public.my_profile()
returns table (
  nickname       text,
  class_year     smallint,
  class_section  char,
  account_status text
)
language sql
stable
security invoker
set search_path = ''
as $$
  select p.nickname, p.class_year, p.class_section, p.account_status
  from core.profiles p
  where p.id = (select auth.uid());
$$;

-- Serve solo lo schema, non le tabelle: le righe restano protette da RLS
grant usage on schema core to authenticated;

revoke all on function public.my_profile() from public, anon;
grant execute on function public.my_profile() to authenticated;
