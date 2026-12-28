// Chiavi IA prese dal Vault di Supabase (cifrate, leggibili solo con la chiave di servizio).
// Le Secrets della funzione, se impostate, hanno la precedenza.
import { rpc } from '../_shared/http.ts';

let cache: { at: number; env: Record<string, string> } | null = null;

export async function vaultEnv(): Promise<Record<string, string>> {
  if (cache && Date.now() - cache.at < 60_000) return cache.env;
  const env = (name: string) => Deno.env.get(name);
  try {
    const keys = await rpc<Record<string, string>>(env, 'ai_vault_keys', {}, 'server');
    cache = { at: Date.now(), env: keys ?? {} };
  } catch {
    console.error('vault: chiavi IA non lette');
    cache = { at: Date.now(), env: {} };
  }
  return cache.env;
}
