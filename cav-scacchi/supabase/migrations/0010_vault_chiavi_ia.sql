-- CAV-Scacchi · 0010 · Chiavi IA nel Vault
-- Le chiavi stanno in vault.secrets (cifrate). Questa funzione le legge solo con la chiave di servizio,
-- usata dalla funzione coach: né anon né utenti loggati possono eseguirla.
create or replace function public.ai_vault_keys()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(name, decrypted_secret), '{}'::jsonb)
  from vault.decrypted_secrets
  where name ~ '^[A-Z0-9]+_API_KEYS$' or name = 'CLOUDFLARE_ACCOUNT_ID';
$$;
revoke all on function public.ai_vault_keys() from public, anon, authenticated;
grant execute on function public.ai_vault_keys() to service_role;
