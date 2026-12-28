import { supabase, FUNCTIONS_URL, ANON } from "./supabase";
import type { Profile } from "./types";

export async function getProfile(uid: string): Promise<Profile | null> {
  const { data } = await supabase.from("mio_profilo").select("*").eq("id", uid).maybeSingle();
  return (data as Profile) ?? null;
}

async function authHeaders(): Promise<Record<string, string>> {
  const { data: { session } } = await supabase.auth.getSession();
  return {
    "Content-Type": "application/json",
    apikey: ANON,
    Authorization: `Bearer ${session?.access_token ?? ""}`,
  };
}

// Assistente AI: fallback unico della suite (app "materials")
export async function callAI(
  messages: { role: "system" | "user" | "assistant"; content: string }[],
  opts: { tier?: "fast" | "deep"; maxTokens?: number } = {}
): Promise<string> {
  // riprova automatica: AI momentaneamente occupata (503) o rete assente, fino a 2 nuovi tentativi
  let r: Response | null = null, j: any = {};
  for (let i = 0; i < 3; i++) {
    try {
      r = await fetch(`${FUNCTIONS_URL}/ai`, { method: "POST", headers: await authHeaders(), body: JSON.stringify({ app: "materials", messages, ...opts }) });
      j = await r.json().catch(() => ({}));
    } catch { r = null; j = {}; }
    const attesa = r ? (r.status === 503 ? Math.min(Number(j.retryAfter) || 3, 99) : 0) : 2;
    if (i === 2 || attesa === 0 || attesa > 8) break;
    await new Promise((ok) => setTimeout(ok, attesa * 1000 + i * 1500));
  }
  if (!r) throw new Error("Assistente non raggiungibile: controlla la connessione.");
  if (!r.ok) {
    throw new Error(
      j.error === "auth_required" ? "Sessione scaduta: torna sul sito CAV e riapri Cav Materials."
      : j.error === "quota" ? "Hai raggiunto il limite di richieste AI per ora."
      : "L'assistente non è disponibile in questo momento. Riprova tra poco."
    );
  }
  return j.text as string;
}

// Eliminazione account: cancella l'utente e, a cascata, tutti i dati e i file (vedi migrazione 009)
export async function deleteAccount(): Promise<void> {
  const { error } = await supabase.rpc("elimina_il_mio_account");
  if (error) throw new Error("Eliminazione non riuscita: riprova oppure scrivi alla segreteria");
  await fetch("/.netlify/functions/sessione", { method: "DELETE", headers: { Authorization: `Bearer ${(await supabase.auth.getSession()).data.session?.access_token ?? ""}` } }).catch(() => undefined);
  await supabase.auth.signOut();
}

// Esportazione dei propri dati (JSON), letti con le regole di sicurezza del database
export async function exportData(uid: string): Promise<Blob> {
  const [profilo, materiali, commenti, voti, preferiti, raccolte, flashcard, derivati, segnalazioni] = await Promise.all([
    supabase.from("mio_profilo").select("*").eq("id", uid).maybeSingle(),
    supabase.from("materiali_materiali").select("*").eq("owner_id", uid),
    supabase.from("materiali_commenti").select("*").eq("user_id", uid),
    supabase.from("materiali_voti").select("*").eq("user_id", uid),
    supabase.from("materiali_preferiti").select("*").eq("user_id", uid),
    supabase.from("materiali_raccolte").select("*, materiali_raccolta_contenuti(materiale_id)").eq("owner_id", uid),
    supabase.from("materiali_flashcard").select("*").eq("owner_id", uid),
    supabase.from("materiali_derivati").select("*").eq("owner_id", uid),
    supabase.from("materiali_segnalazioni").select("*").eq("user_id", uid),
  ]);
  const dati = {
    formato: "cav-materials-export", versione: 2, esportato_il: new Date().toISOString(),
    profilo: profilo.data, materiali: materiali.data, commenti: commenti.data, voti: voti.data,
    preferiti: preferiti.data, raccolte: raccolte.data, flashcard: flashcard.data,
    derivati: derivati.data, segnalazioni: segnalazioni.data,
  };
  return new Blob([JSON.stringify(dati, null, 2)], { type: "application/json" });
}
