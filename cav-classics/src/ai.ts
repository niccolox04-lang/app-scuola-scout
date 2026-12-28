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
  auth_required: "Accedi con il tuo account per usare i tutor AI.",
  all_providers_failed: "Tutti i provider gratuiti sono al limite o non rispondono. Riprova tra poco.",
};
async function ask(messages: ChatMsg[], tier: "fast" | "deep", maxTokens?: number): Promise<AiResult> {
  try {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (supabaseConfigured) { try { const t = (await (await getSupabase()).auth.getSession()).data.session?.access_token; if (t) headers.Authorization = `Bearer ${t}`; } catch { /* senza token il server rifiutera' */ } }
    const r = await fetch("/api/ai", { method: "POST", headers, body: JSON.stringify({ messages, tier, maxTokens }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return { ok: false, error: ERR[j.error] || "Errore del servizio AI.", code: j.error };
    return { ok: true, text: j.text, provider: j.provider, model: j.model };
  } catch { return { ok: false, error: "Servizio AI non raggiungibile (in locale usa `netlify dev`).", code: "network" }; }
}
export async function askAI(messages: ChatMsg[], tier: "fast" | "deep" = "deep", maxTokens?: number): Promise<AiResult> { loading.start(); try { return await ask(messages, tier, maxTokens); } finally { loading.end(); } }
export const TUTOR_SYSTEM = "Sei un tutor di greco antico e latino per studenti italiani. Rispondi in italiano, in modo didattico e preciso. Non inventare forme, paradigmi o etimologie: se sei incerto dillo e distingui fatti certi da ipotesi. Se un'analisi è ambigua, elenca le alternative.";
