import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

// Client pubblico: usa solo la publishable key, mai la service role.
// Senza variabili l'app resta in modalità DEMO e non salva nulla.
export const supabase: SupabaseClient | null =
  url && key ? createClient(url, key) : null;

export function isDemoMode(): boolean {
  return supabase === null;
}
