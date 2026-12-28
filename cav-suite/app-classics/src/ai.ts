import { loading } from "./ui/loading";
import { getSupabase, supabaseConfigured } from "./storage/client";
export type Part = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };
export type ChatMsg = { role: "system" | "user" | "assistant"; content: string | Part[] };
export type AiResult = { ok: true; text: string; provider: string; model: string } | { ok: false; error: string; code?: string };
const ERR: Record<string, string> = {
  not_configured: "Nessun provider AI configurato: aggiungi le chiavi nelle variabili d'ambiente di Netlify.",
  rate_limited: "Troppe richieste: riprova tra un minuto.",
  daily_cap: "Limite giornaliero del servizio AI raggiunto: riprova domani.",
  bad_request: "Richiesta non valida.",
  no_vision: "Nessun provider con lettura di immagini disponibile.",
  auth_required: "Sessione scaduta: torna sul sito CAV e riapri Cav Classics.",
  quota: "Hai raggiunto il limite di richieste AI per ora.",
  service_unavailable: "Servizio AI momentaneamente non disponibile. Riprova tra poco.",
  all_providers_failed: "Tutti i provider gratuiti sono al limite o non rispondono. Riprova tra poco.",
};
async function ask(messages: ChatMsg[], tier: "fast" | "deep", maxTokens?: number): Promise<AiResult> {
  try {
    // Fallback unico della suite (funzione ai su cav-study): nessuna chiave in questa app
    const base = String(import.meta.env.VITE_SUPABASE_URL || "");
    const key = String(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "");
    let token = key;
    try { const t = (await (await getSupabase()).auth.getSession()).data.session?.access_token; if (t) token = t; } catch { /* */ }
    const headers: Record<string, string> = { "Content-Type": "application/json", apikey: key, Authorization: `Bearer ${token}` };
    // riprova automatica: se l'AI è momentaneamente occupata o la rete cade, riprova fino a 2 volte con breve attesa
    let r: Response | null = null, j: any = {};
    for (let i = 0; i < 3; i++) {
      try { r = await fetch(`${base}/functions/v1/ai`, { method: "POST", headers, body: JSON.stringify({ app: "classics", messages, tier, maxTokens }) }); j = await r.json().catch(() => ({})); }
      catch { r = null; j = {}; }
      const attesa = r ? (r.status === 503 ? Math.min(Number(j.retryAfter) || 3, 99) : 0) : 2;
      if (i === 2 || attesa === 0 || attesa > 8) break;
      await new Promise((ok) => setTimeout(ok, attesa * 1000 + i * 1500));
    }
    if (!r) return { ok: false, error: "Servizio AI non raggiungibile. Controlla la connessione.", code: "network" };
    if (!r.ok) return { ok: false, error: ERR[j.error] || "Errore del servizio AI.", code: j.error };
    return { ok: true, text: j.text, provider: j.provider, model: j.model };
  } catch { return { ok: false, error: "Servizio AI non raggiungibile. Controlla la connessione.", code: "network" }; }
}
export async function askAI(messages: ChatMsg[], tier: "fast" | "deep" = "deep", maxTokens?: number): Promise<AiResult> { loading.start(); try { return await ask(messages, tier, maxTokens); } finally { loading.end(); } }
export const TUTOR_SYSTEM = "Sei un tutor di greco antico e latino per studenti italiani. Rispondi in italiano, in modo didattico e preciso. Non inventare forme, paradigmi o etimologie: se sei incerto dillo e distingui fatti certi da ipotesi. Se un'analisi è ambigua, elenca le alternative.";
