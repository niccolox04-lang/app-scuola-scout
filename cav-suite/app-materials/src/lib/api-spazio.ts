import { supabase } from "./supabase";

// Segnala all'amministrazione (solo conteggio/motivo, nessun contenuto) un caricamento non riuscito.
// Se la funzione non esiste ancora sul database l'errore viene ignorato.
export async function segnalaFallito(fase: string, motivo: string): Promise<void> {
  try { await supabase.rpc("materiali_segnala_upload_fallito", { p_fase: fase, p_motivo: motivo.slice(0, 200) }); } catch { /* */ }
}
