// Endpoint AI UNICO per le quattro app: POST /functions/v1/ai
// Body: { app: "arena"|"audio"|"classics"|"materials", messages, tier?, maxTokens? }
// Le chiavi dei provider stanno in Supabase Vault e vengono lette dal database.
import { createRouter } from "../_shared/router.ts";
import { json, preflight, rpc, utente } from "../_shared/http.ts";
import { leggiRichiesta, MAX_BODY } from "./valida.ts";

const PER_HOUR = 60;
const KEYS_TTL = 10 * 60_000;

type Chiave = { chiave_id: number; provider: string; chiave: string };
let cache: { at: number; router: ReturnType<typeof createRouter>; mappa: Record<string, number[]> } | null = null;

// Router con le chiavi aggiornate dal database (ricaricate ogni 10 minuti per istanza)
async function routerAttivo() {
  if (cache && Date.now() - cache.at < KEYS_TTL) return cache;
  let righe: Chiave[];
  try { righe = await rpc<Chiave[]>("ai_chiavi_attive", {}); }
  catch (e) { if (cache) { cache.at = Date.now() - KEYS_TTL + 60_000; return cache; } throw e; }
  const e: Record<string, string | undefined> = Deno.env.toObject();
  const perProvider: Record<string, Chiave[]> = {};
  for (const r of righe) (perProvider[r.provider] ??= []).push(r);
  // L'ID account Cloudflare non e' una chiave API: sta nel Vault come "provider" a parte e va nella variabile attesa dal router
  const cfId = perProvider["CLOUDFLARE_ACCOUNT_ID"]?.[0]?.chiave; if (cfId) e.CLOUDFLARE_ACCOUNT_ID = cfId;
  delete perProvider["CLOUDFLARE_ACCOUNT_ID"];
  const mappa: Record<string, number[]> = {};
  for (const [provider, lista] of Object.entries(perProvider)) {
    e[`${provider}_API_KEYS`] = lista.map((x) => x.chiave).join(",");
    mappa[provider] = lista.map((x) => x.chiave_id);
  }
  cache = { at: Date.now(), router: createRouter(e), mappa };
  return cache;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return preflight(req);
  if (req.method !== "POST") return json(req, { error: "method" }, 405);

  const u = await utente(req);
  if (!u) return json(req, { error: "auth_required" }, 401);

  const raw = await req.text();
  if (raw.length > MAX_BODY) return json(req, { error: "too_large" }, 413);
  const letta = leggiRichiesta(raw);
  if (letta.errore) return json(req, { error: letta.errore }, letta.errore === "too_large" ? 413 : 400);
  const body = letta.richiesta!;

  // Quota per utente, condivisa tra tutte le app: la richiesta viene prenotata prima di spendere. Se il database non risponde, niente AI.
  let prenotazione: number | null;
  try { prenotazione = await rpc<number | null>("ai_prenota", { p_profilo: u.id, p_app: body.app, p_max: PER_HOUR }); }
  catch { return json(req, { error: "service_unavailable" }, 503); }
  if (prenotazione === null) return json(req, { error: "quota" }, 429);

  let attivo;
  try { attivo = await routerAttivo(); } catch { return json(req, { error: "service_unavailable" }, 503); }
  const { router, mappa } = attivo;
  const r = await router.handle({ messages: body.messages, tier: body.tier, maxTokens: body.maxTokens, cache: body.cache } as any, `u:${u.id}`, []);

  // Stato di ogni chiave tentata (ok/errore) e log dell'uso: tutto visibile in Supabase
  const eventi = ((r as any).events || []) as { provider: string; kid: string; ok: boolean; final: boolean }[];
  const idChiave = (ev: { provider: string; kid: string }) => mappa[ev.provider]?.[Number(ev.kid.replace("k", "")) - 1] ?? null;
  for (const ev of eventi) await rpc("ai_chiave_esito", { p_chiave_id: idChiave(ev), p_ok: ev.ok }).catch(() => {});
  const finale = eventi.find((e) => e.final);
  await rpc("ai_concludi", {
    p_id: prenotazione,
    p_provider: finale?.provider ?? null,
    p_chiave_id: finale ? idChiave(finale) : null,
    p_esito: r.status === 200 ? "ok" : "errore",
  }).catch(() => {});

  return json(req, r.json, r.status);
});
