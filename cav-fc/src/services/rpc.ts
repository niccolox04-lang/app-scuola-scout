import type { SupabaseClient } from '@supabase/supabase-js';

// Chiamata a una funzione del database: l'errore diventa un'eccezione con il messaggio italiano.
export async function rpc<T = unknown>(client: SupabaseClient, name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await client.rpc(name, args);
  if (error) throw new Error(error.message);
  return data as T;
}
