// AI Router: classificazione -> modello -> chiave -> fallback. Puro e testabile (fetch/orologio iniettabili).
export type Msg = { role: "system" | "user" | "assistant"; content: any }; // stringa oppure parti testo/immagine
const clen = (c: any): number => (Array.isArray(c) ? c.reduce((a: number, p: any) => a + (p?.type === "image_url" ? 2000 : String(p?.text ?? "").length), 0) : String(c ?? "").length);
const cleanContent = (c: any) => (Array.isArray(c) ? c.slice(0, 9).map((p: any) => (p?.type === "image_url" && typeof p?.image_url?.url === "string" && p.image_url.url.startsWith("data:image/") && p.image_url.url.length < 3_500_000 ? { type: "image_url", image_url: { url: p.image_url.url } } : { type: "text", text: String(p?.text ?? "").slice(0, 8000) })) : String(c ?? "").slice(0, 8000));
import { PROVIDERS } from "./providers.ts";
export type Ev = { provider: string; model: string; kid: string; ok: boolean; ms: number; err: string | null; cached: boolean; final: boolean };
export type Env = Record<string, string | undefined>;
type Tier = "fast" | "deep";
type Prov = { id: string; url: string; keys: string[]; deep: string[]; fast: string[] };
type Slot = { provider: string; url: string; key: string; kid: string; model: string; tier: Tier };
type Def = { id: string; url: string; keyEnv: string; deep: string[]; fast: string[]; keyless?: boolean };
const list = (s?: string) => (s || "").split(",").map((x) => x.trim()).filter(Boolean);

export function loadProviders(env: Env): Prov[] {
  const off = new Set(list(env.AI_DISABLED_PROVIDERS).map((x) => x.toLowerCase()));
  // Modelli: i primi sono i piu' potenti (tier deep), l'ultimo il piu' economico (tier fast); con 1 solo modello vale per entrambi.
  const defs: Def[] = PROVIDERS.map((p) => ({ id: p.id, url: `${p.url}/chat/completions`, keyEnv: p.keyEnv, keyless: p.keyless, deep: p.models.length > 1 ? p.models.slice(0, -1) : p.models, fast: p.models.length > 1 ? p.models.slice(-1) : p.models }));
  // Provider extra OpenAI-compatibili: AI_EXTRA_PROVIDERS='[{"name":"x","url":"https://…/chat/completions","keyEnv":"X","deep":"m1,m2","fast":"m3"}]'
  try { for (const e of JSON.parse(env.AI_EXTRA_PROVIDERS || "[]")) if (e?.name && e?.url && e?.keyEnv && e?.deep) defs.push({ id: String(e.name).toLowerCase(), url: e.url, keyEnv: e.keyEnv, deep: list(e.deep), fast: list(e.fast || e.deep) }); } catch { /* config extra non valida: ignorata */ }
  const out: Prov[] = [];
  for (const d of defs) {
    if (off.has(d.id) || off.has(d.keyEnv.toLowerCase())) continue;
    let url = d.url;
    if (url.includes("{CF}")) { const cf = env.CLOUDFLARE_ACCOUNT_ID; if (!cf) continue; url = url.replace("{CF}", cf); }
    let keys = list(env[`${d.keyEnv}_API_KEYS`] || env[`${d.keyEnv}_API_KEY`]);
    if (!keys.length && d.keyless && env.AI_ENABLE_KEYLESS === "1") keys = [""]; // endpoint senza chiave: solo se abilitato esplicitamente
    if (!keys.length) continue;
    const deep = list(env[`${d.keyEnv}_MODELS`]), fast = list(env[`${d.keyEnv}_FAST_MODELS`]);
    out.push({ id: d.id, url, keys, deep: deep.length ? deep : d.deep, fast: fast.length ? fast : d.fast });
  }
  return out;
}

const hash = (s: string) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return String(h); };
// Durata del cooldown per tipo di errore (429 con "al giorno" = quota giornaliera esaurita).
export function cooldownFor(status: number, body: string, retryAfter: number) {
  if (status === 429) return /per day|daily|quota|exhausted/i.test(body) ? 6 * 3600e3 : retryAfter > 0 ? retryAfter * 1e3 : 60e3;
  if (status === 401 || status === 402 || status === 403) return 24 * 3600e3;
  if (status === 400 || status === 413 || status === 422) return 120e3;
  if (status === 404) return 6 * 3600e3;
  if (status >= 500) return 30e3;
  return 15e3;
}
export const classify = (messages: Msg[], hint?: string): Tier => hint === "fast" || hint === "deep" ? hint : messages.reduce((a, m) => a + clen(m.content), 0) < 400 ? "fast" : "deep";

export function createRouter(env: Env, deps: { fetchImpl?: typeof fetch; now?: () => number } = {}) {
  const fx = deps.fetchImpl ?? fetch, now = deps.now ?? Date.now, provs = loadProviders(env);
  const slots: Slot[] = provs.flatMap((p) => p.keys.flatMap((key, i) => [...p.deep.map((m) => ({ provider: p.id, url: p.url, key, kid: `k${i + 1}`, model: m, tier: "deep" as Tier })), ...p.fast.map((m) => ({ provider: p.id, url: p.url, key, kid: `k${i + 1}`, model: m, tier: "fast" as Tier }))]));
  const sid = (s: Slot) => `${s.provider}#${s.kid}|${s.model}`;
  const cool = new Map<string, number>(), stats = new Map<string, { req: number; ok: number; fail: number; ms: number; last?: string }>(), cache = new Map<string, { text: string; provider: string; model: string; exp: number }>(), hits = new Map<string, number[]>();
  const soft = new Set<string>(); // pause dovute a guasti temporanei (rete, timeout, 5xx), non a limiti dichiarati dal provider
  let rr = 0, day = "", used = 0;
  const st = (p: string) => stats.get(p) ?? (stats.set(p, { req: 0, ok: 0, fail: 0, ms: 0 }), stats.get(p)!);
  const rate = (ip: string) => { const max = Number(env.RATE_LIMIT_PER_MIN || 20), t = now(), a = (hits.get(ip) || []).filter((x) => t - x < 60e3); a.push(t); hits.set(ip, a); return a.length > max; };
  const log = (o: Record<string, unknown>) => console.log(JSON.stringify({ t: new Date(now()).toISOString(), ...o })); // mai chiavi né contenuti

  // Chiavi personali (own): provano per prime; se falliscono si passa alle chiavi del sito. Niente cache per chi usa le proprie chiavi.
  function ownSlotsFor(own: { provider: string; key: string }[], who: string, vision: boolean, tier: Tier): Slot[] {
    const byId: Record<string, string> = {};
    for (const o of own) if (o.key) byId[o.provider] = o.key;
    if (!Object.keys(byId).length) return [];
    const over: Env = {};
    for (const p of PROVIDERS) if (byId[p.id]) over[`${p.keyEnv}_API_KEYS`] = byId[p.id];
    const visionIds = list(env.AI_VISION_PROVIDERS || "gemini").map((x) => x.toLowerCase());
    const out: Slot[] = [], kid = `own${hash(who)}`;
    for (const pv of loadProviders({ ...env, ...over }).filter((x) => byId[x.id])) {
      if (vision && !visionIds.includes(pv.id)) continue;
      for (const m of pv.deep) out.push({ provider: pv.id, url: pv.url, key: byId[pv.id], kid, model: m, tier: "deep" });
      for (const m of pv.fast) out.push({ provider: pv.id, url: pv.url, key: byId[pv.id], kid, model: m, tier: "fast" });
    }
    return [...out.filter((s) => s.tier === tier), ...out.filter((s) => s.tier !== tier)];
  }

  async function handle(body: any, ip: string, own: { provider: string; key: string }[] = []): Promise<{ status: number; json: any; events: Ev[] }> {
    const evs: Ev[] = [], fin = (err: string, ok = false, cached = false, provider = "-", model = "-") => evs.push({ provider, model, kid: "-", ok, ms: 0, err: ok ? null : err, cached, final: true });
    const messages: Msg[] = Array.isArray(body?.messages) ? body.messages.slice(-20).map((m: Msg) => ({ role: m.role, content: cleanContent(m.content) })) : [];
    if (!messages.length) return { status: 400, json: { error: "bad_request" }, events: evs };
    if (rate(ip)) { fin("rate_limited"); return { status: 429, json: { error: "rate_limited" }, events: evs }; }
    const d = new Date(now()).toISOString().slice(0, 10); if (d !== day) { day = d; used = 0; }
    if (used >= Number(env.AI_DAILY_CAP || 2000)) { fin("daily_cap"); return { status: 429, json: { error: "daily_cap" }, events: evs }; }
    if (!slots.length) { fin("not_configured"); return { status: 503, json: { error: "not_configured" }, events: evs }; }
    const tier = classify(messages, body?.tier), maxTokens = Math.min(Number(body?.maxTokens) || 1600, 2000);
    // Immagini: solo provider con visione (default gemini; AI_VISION_PROVIDERS). Senza, 422 no_vision e il client ripiega sull'OCR.
    const vision = messages.some((m) => Array.isArray(m.content) && m.content.some((p: any) => p?.type === "image_url"));
    const vset = new Set(list(env.AI_VISION_PROVIDERS || "gemini").map((x) => x.toLowerCase())), pool = vision ? slots.filter((x) => vset.has(x.provider)) : slots;
    if (vision && !pool.length) { fin("no_vision"); return { status: 422, json: { error: "no_vision" }, events: evs }; }
    const ck = hash(tier + JSON.stringify(messages)), c = cache.get(ck);
    if (body?.cache !== false && !vision && !own.length && c && c.exp > now()) { fin("", true, true, "cache", c.model); return { status: 200, json: { text: c.text, provider: c.provider, model: c.model, cached: true }, events: evs }; }
    const mix = (a: Slot[]) => { const k = a.length ? rr++ % a.length : 0; return [...a.slice(k), ...a.slice(0, k)]; };
    const ownQ = ownSlotsFor(own, ip, vision, tier);
    const all = [...ownQ, ...mix(pool.filter((s) => s.tier === tier)), ...mix(pool.filter((s) => s.tier !== tier))];
    let queue = all.filter((s) => (cool.get(sid(s)) ?? 0) <= now());
    // Ultima spiaggia: se tutto è in pausa per guasti temporanei (rete, timeout, 5xx) riprova i 2 slot che si liberano prima.
    // Rispetta i limiti dichiarati dal provider (429, chiavi disabilitate, quota giornaliera).
    const ultimaSpiaggia = !queue.length;
    if (ultimaSpiaggia) queue = all.filter((s) => soft.has(sid(s))).sort((a, b) => (cool.get(sid(a)) ?? 0) - (cool.get(sid(b)) ?? 0)).slice(0, 2);
    const tried: string[] = [], deadline = now() + 25e3;
    for (const s of queue) {
      const left = deadline - now(); if (left < 1500) break;
      const ac = new AbortController(), timer = setTimeout(() => ac.abort(), Math.min(10e3, left)), t0 = now(), ps = st(s.provider);
      ps.req++; used++;
      try {
        const r = await fx(s.url, { method: "POST", signal: ac.signal, headers: { "Content-Type": "application/json", ...(s.key ? { Authorization: `Bearer ${s.key}` } : {}) }, body: JSON.stringify({ model: s.model, messages, max_tokens: maxTokens, temperature: 0.3 }) });
        if (!r.ok) { const txt = await r.text().catch(() => ""); cool.set(sid(s), now() + cooldownFor(r.status, txt, Number(r.headers.get("retry-after")))); if (r.status >= 500) soft.add(sid(s)); else soft.delete(sid(s)); throw new Error(`http_${r.status}`); }
        const j: any = await r.json().catch(() => null); let text = j?.choices?.[0]?.message?.content;
        if (Array.isArray(text)) text = text.map((x: any) => x?.text || "").join("");
        if (typeof text === "string") text = text.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
        if (typeof text !== "string" || !text.trim()) { cool.set(sid(s), now() + 15e3); soft.add(sid(s)); throw new Error("malformed"); }
        soft.delete(sid(s)); const ms = now() - t0; ps.ok++; ps.ms += ms;
        if (!vision && !own.length && messages.reduce((a, m) => a + clen(m.content), 0) < 6000) { if (cache.size > 200) cache.delete(cache.keys().next().value as string); cache.set(ck, { text, provider: s.provider, model: s.model, exp: now() + 24 * 3600e3 }); }
        log({ provider: s.provider, model: s.model, kid: s.kid, ok: true, ms });
        evs.push({ provider: s.provider, model: s.model, kid: s.kid, ok: true, ms, err: null, cached: false, final: true });
        return { status: 200, json: { text, provider: s.provider, model: s.model, attempts: tried.length + 1 }, events: evs };
      } catch (e: any) {
        const code = e?.name === "AbortError" ? "timeout" : e?.message || "network"; if (code === "timeout" || code === "network") { cool.set(sid(s), now() + 20e3); soft.add(sid(s)); }
        ps.fail++; ps.last = code; evs.push({ provider: s.provider, model: s.model, kid: s.kid, ok: false, ms: now() - t0, err: code, cached: false, final: false }); tried.push(`${s.provider}:${code}`); log({ provider: s.provider, model: s.model, kid: s.kid, ok: false, err: code });
      } finally { clearTimeout(timer); }
    }
    fin("all_providers_failed");
    // Tra quanti secondi si libera il primo slot: il client lo usa per riprovare da solo
    const prossimo = Math.min(...all.map((s) => cool.get(sid(s)) ?? 0)) - now();
    return { status: 503, json: { error: "all_providers_failed", tried, retryAfter: Math.max(1, Math.ceil((Number.isFinite(prossimo) ? prossimo : 30e3) / 1e3)) }, events: evs };
  }

  // Diagnostica: nessuna chiave, solo indici (k1, k2…) e stati.
  function status() {
    return { instance: "stato di questa istanza (non condiviso tra istanze)", usedToday: used, cacheEntries: cache.size, providers: provs.map((p) => {
      const s = st(p.id);
      return { name: p.id, deepModels: p.deep, fastModels: p.fast, requests: s.req, ok: s.ok, fail: s.fail, avgMs: s.ok ? Math.round(s.ms / s.ok) : null, lastError: s.last ?? null,
        keys: p.keys.map((_, i) => { const mine = slots.filter((x) => x.provider === p.id && x.kid === `k${i + 1}`), wait = Math.min(...mine.map((x) => Math.max(0, (cool.get(sid(x)) ?? 0) - now()))); return { id: `k${i + 1}`, state: wait > 0 ? (wait > 3600e3 ? "disabilitata/quota esaurita" : "cooldown") : "disponibile", secondsLeft: Math.round(wait / 1e3) }; }) };
    }) };
  }
  return { handle, status, hasProviders: slots.length > 0 };
}
