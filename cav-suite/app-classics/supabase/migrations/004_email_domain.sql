-- Blocca la registrazione con email non istituzionali (controllo SERVER, non aggirabile dal browser).
-- Compilare l'elenco con i domini ammessi e applicare nello SQL Editor. Con elenco vuoto non blocca nulla.
create or replace function public.enforce_allowed_email_domain() returns trigger language plpgsql security definer set search_path = '' as $$
declare allowed text[] := array['lcavour.it']::text[];
begin
  if cardinality(allowed) > 0 and not (lower(split_part(new.email, '@', 2)) = any (allowed)) then
    raise exception 'email_domain_not_allowed';
  end if;
  return new;
end $$;
drop trigger if exists enforce_email_domain on auth.users;
create trigger enforce_email_domain before insert on auth.users for each row execute function public.enforce_allowed_email_domain();
