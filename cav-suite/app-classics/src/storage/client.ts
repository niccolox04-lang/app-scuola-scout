// Client Supabase caricato SOLO se le variabili esistono (e solo allora scarica la libreria): l'app funziona anche senza.
import type { SupabaseClient } from "@supabase/supabase-js";
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined, key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
export const supabaseConfigured = Boolean(url && key);
let p: Promise<SupabaseClient> | null = null;
export const getSupabase = () => (p ??= import("@supabase/supabase-js").then((m) => m.createClient(url!, key!, { auth: { detectSessionInUrl: false } })));
