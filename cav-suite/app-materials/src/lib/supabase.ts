import { createClient } from "@supabase/supabase-js";

// Progetto Supabase unico della suite (cav-study). Chiavi pubbliche: la sicurezza sta nelle regole del database.
export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string;
export const ANON = import.meta.env.VITE_SUPABASE_ANON_KEY as string;
export const FUNCTIONS_URL = `${SUPABASE_URL}/functions/v1`;
export const HUB_URL = (import.meta.env.VITE_HUB_URL as string) || "https://cav-hub.netlify.app";

export const supabase = createClient(SUPABASE_URL, ANON, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
});

// Arrivo dal sito principale: sessione preparata dalla pagina di ingresso del blocco d'accesso.
export async function scambiaCodiceDalHub(): Promise<void> {
  const passaggio = sessionStorage.getItem("cav_passaggio");
  if (passaggio) { sessionStorage.removeItem("cav_passaggio"); await supabase.auth.setSession(JSON.parse(passaggio)); }
}

export function vaiAlHub(): void {
  location.replace(`${HUB_URL}/?app=materials`);
}
