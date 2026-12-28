// Trascrizione audio per Cav Audio: POST /functions/v1/trascrivi?lang=it&hint=...  (body: audio/wav)
// Catena: Groq Whisper -> Cloudflare Whisper -> Mistral Voxtral. Chiavi dal database (Vault).
import { json, preflight, rpc, utente, env } from "../_shared/http.ts";

const MAX_BYTES = 5_900_000, PER_HOUR = 60;
type Chiave = { chiave_id: number; provider: string; chiave: string };

type Motore = {
  nome: string; provider: string; modello: string;
  run: (b: Uint8Array, lang: string, hint: string, chiave: string, account: string) => Promise<Response>;
  parse: (j: any) => { s: number; e: number; t: string }[];
};

const form = (b: Uint8Array, modello: string, lang: string, hint: string, seg: boolean) => {
  const f = new FormData();
  f.append("file", new Blob([b as Uint8Array<ArrayBuffer>], { type: "audio/wav" }), "a.wav");
  f.append("model", modello);
  if (seg) { f.append("response_format", "verbose_json"); f.append("timestamp_granularities[]", "segment"); }
  if (lang) f.append("language", lang);
  if (hint) f.append("prompt", hint);
  return f;
};
const daOpenAI = (j: any) => j.segments?.length
  ? j.segments.map((s: any) => ({ s: s.start, e: s.end, t: String(s.text).trim() }))
  : [{ s: 0, e: 0, t: String(j.text || "").trim() }];

// base64 a blocchi: passare tutti i byte come argomenti esaurisce lo stack gia' oltre ~100 KB
const base64 = (b: Uint8Array) => { let s = ""; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };
const attesa = () => AbortSignal.timeout(40_000);

const MOTORI: Motore[] = [
  { nome: "Groq", provider: "GROQ", modello: "whisper-large-v3-turbo",
    run: (b, l, h, k) => fetch("https://api.groq.com/openai/v1/audio/transcriptions", { method: "POST", headers: { Authorization: `Bearer ${k}` }, body: form(b, "whisper-large-v3-turbo", l, h, true), signal: attesa() }),
    parse: daOpenAI },
  { nome: "Groq", provider: "GROQ", modello: "whisper-large-v3",
    run: (b, l, h, k) => fetch("https://api.groq.com/openai/v1/audio/transcriptions", { method: "POST", headers: { Authorization: `Bearer ${k}` }, body: form(b, "whisper-large-v3", l, h, true), signal: attesa() }),
    parse: daOpenAI },
  { nome: "Cloudflare", provider: "CLOUDFLARE", modello: "whisper-large-v3-turbo",
    run: (b, l, _h, k, account) => fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/@cf/openai/whisper-large-v3-turbo`, {
      method: "POST", headers: { Authorization: `Bearer ${k}`, "Content-Type": "application/json" },
      body: JSON.stringify({ audio: base64(b), ...(l ? { language: l } : {}) }), signal: attesa(),
    }),
    parse: (j) => { const r = j.result || {}; return r.segments?.length ? r.segments.map((s: any) => ({ s: s.start, e: s.end, t: String(s.text).trim() })) : [{ s: 0, e: 0, t: String(r.text || "").trim() }]; } },
  { nome: "Mistral", provider: "MISTRAL", modello: "voxtral-mini-latest",
    run: (b, l, h, k) => fetch("https://api.mistral.ai/v1/audio/transcriptions", { method: "POST", headers: { Authorization: `Bearer ${k}` }, body: form(b, "voxtral-mini-latest", l, "", false), signal: attesa() }),
    parse: daOpenAI },
];

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return preflight(req);
  if (req.method !== "POST") return json(req, { error: "method" }, 405);

  const u = await utente(req);
  if (!u) return json(req, { error: "auth_required" }, 401);

  const buf = new Uint8Array(await req.arrayBuffer());
  if (!buf.byteLength) return json(req, { error: "empty" }, 400);
  if (buf.byteLength > MAX_BYTES) return json(req, { error: "too_large" }, 413);

  // prenotazione atomica: richieste lanciate insieme non possono superare la quota
  let prenotazione: number | null;
  try { prenotazione = await rpc<number | null>("ai_prenota", { p_profilo: u.id, p_app: "audio", p_max: PER_HOUR * 3 }); }
  catch { return json(req, { error: "service_unavailable" }, 503); }
  if (prenotazione === null) return json(req, { error: "quota" }, 429);

  const url = new URL(req.url);
  const lang = (url.searchParams.get("lang") || "").slice(0, 8);
  const hint = (url.searchParams.get("hint") || "").slice(0, 400);

  let chiavi: Chiave[];
  try { chiavi = await rpc<Chiave[]>("ai_chiavi_attive", {}); }
  catch {
    // prenotazione gia' aperta: va chiusa con lo stesso esito delle altre uscite, altrimenti resta appesa e consuma quota
    await rpc("ai_concludi", { p_id: prenotazione, p_provider: null, p_chiave_id: null, p_esito: "errore" }).catch(() => {});
    return json(req, { error: "service_unavailable" }, 503);
  }
  // l'identificativo dell'account Cloudflare sta nel Vault insieme alle chiavi, come per la funzione `ai`
  const account = chiavi.find((c) => c.provider === "CLOUDFLARE_ACCOUNT_ID")?.chiave ?? env("CLOUDFLARE_ACCOUNT_ID");
  const errori: string[] = [];
  for (const m of MOTORI) {
    if (m.provider === "CLOUDFLARE" && !account) continue;
    const lista = chiavi.filter((c) => c.provider === m.provider);
    for (const c of lista) {
      try {
        const r = await m.run(buf, lang, hint, c.chiave, account);
        if (r.ok) {
          const segs = m.parse(await r.json());
          await rpc("ai_chiave_esito", { p_chiave_id: c.chiave_id, p_ok: true }).catch(() => {});
          await rpc("ai_concludi", { p_id: prenotazione, p_provider: m.provider, p_chiave_id: c.chiave_id, p_esito: "ok" }).catch(() => {});
          return json(req, { segments: segs.filter((s) => s.t), provider: m.nome, model: m.modello });
        }
        // Chiave esaurita o non valida: la registra e passa alla successiva
        errori.push(`${m.nome}:${r.status}`);
        await rpc("ai_chiave_esito", { p_chiave_id: c.chiave_id, p_ok: false }).catch(() => {});
      } catch { errori.push(`${m.nome}:rete`); }
    }
  }
  await rpc("ai_concludi", { p_id: prenotazione, p_provider: null, p_chiave_id: null, p_esito: "errore" }).catch(() => {});
  return json(req, { error: chiavi.length ? "busy" : "not_configured", tried: errori }, 503);
});
