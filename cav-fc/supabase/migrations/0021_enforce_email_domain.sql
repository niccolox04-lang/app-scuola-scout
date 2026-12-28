-- =============================================================
-- CAV-FC · Migrazione 0021 · Dominio istituzionale imposto su auth.users
-- L'hook "Before User Created" copre solo la registrazione e solo se attivato
-- nel dashboard. Questo trigger vale sempre, anche per il cambio di email.
-- Decisioni: D-001, D-006
-- =============================================================

create or replace function security.enforce_institutional_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.email is distinct from old.email then
    if not coalesce(security.is_institutional_email(new.email), false) then
      raise exception 'Sono ammessi solo indirizzi istituzionali @lcavour.it' using errcode = '23514';
    end if;
  end if;

  -- Cambio di email in attesa di conferma
  if coalesce(new.email_change, '') <> ''
     and (tg_op = 'INSERT' or new.email_change is distinct from old.email_change)
     and not security.is_institutional_email(new.email_change) then
    raise exception 'Sono ammessi solo indirizzi istituzionali @lcavour.it' using errcode = '23514';
  end if;

  return new;
end;
$$;

revoke all on function security.enforce_institutional_email() from public, anon, authenticated;

drop trigger if exists enforce_institutional_email on auth.users;
create trigger enforce_institutional_email
  before insert or update of email, email_change on auth.users
  for each row execute function security.enforce_institutional_email();
