import assert from "node:assert";
import { createRouter, cooldownFor, classify } from "../netlify/lib/router.ts";
const body = { messages: [{ role: "user", content: "ciao" }], cache: false };
const res = (status: number, json: any = {}, headers: Record<string, string> = {}) => new Response(JSON.stringify(json), { status, headers });
const ok = (t = "risposta") => res(200, { choices: [{ message: { content: t } }] });
const mk = (env: Record<string, string>, f: (url: string, init: any) => Promise<Response>, now = () => Date.now()) => createRouter({ RATE_LIMIT_PER_MIN: "1000", ...env }, { fetchImpl: f as any, now });
let n = 0;
const t = async (name: string, fn: () => Promise<void> | void) => { await fn(); n++; console.log("ok -", name); };

await t("non configurato", async () => { const r = await mk({}, async () => ok()).handle(body, "ip"); assert.equal(r.json.error, "not_configured"); });
await t("fallback 429 -> altro provider, poi cooldown evita di riprovare il primo", async () => {
  const calls: string[] = []; const f = async (u: string) => { calls.push(u); return u.includes("groq") ? res(429, {}, { "retry-after": "30" }) : ok("da gemini"); };
  const r = mk({ GROQ_API_KEYS: "a", GEMINI_API_KEYS: "b" }, f);
  const r1 = await r.handle({ ...body, tier: "deep" }, "ip"); assert.equal(r1.status, 200);
  const before = calls.filter((c) => c.includes("groq")).length;
  for (let i = 0; i < 4; i++) await r.handle({ ...body, tier: "deep" }, "ip");
  assert.ok(calls.filter((c) => c.includes("groq")).length <= before + 1, "groq in cooldown non va richiamato");
});
await t("401 su una chiave -> usa la seconda chiave dello stesso provider", async () => {
  const f = async (_u: string, i: any) => i.headers.Authorization.endsWith("bad") ? res(401) : ok("seconda chiave");
  const r = await mk({ GROQ_API_KEYS: "bad,good" }, f).handle(body, "ip"); assert.equal(r.json.text, "seconda chiave");
});
await t("risposta malformata -> prova il successivo", async () => {
  const f = async (u: string) => u.includes("groq") ? res(200, { nope: 1 }) : ok("ok");
  const r = await mk({ GROQ_API_KEYS: "a", MISTRAL_API_KEYS: "m" }, f).handle(body, "ip"); assert.equal(r.status, 200);
});
await t("tutti falliscono -> all_providers_failed con elenco tentativi senza chiavi", async () => {
  const r = await mk({ GROQ_API_KEYS: "SECRETKEY" }, async () => res(500)).handle(body, "ip");
  assert.equal(r.json.error, "all_providers_failed"); assert.ok(!JSON.stringify(r.json).includes("SECRETKEY"));
});
await t("cache: seconda richiesta identica non chiama il provider", async () => {
  let c = 0; const r = mk({ GROQ_API_KEYS: "a" }, async () => (c++, ok("x"))); const b = { messages: [{ role: "user", content: "stessa" }] };
  await r.handle(b, "ip"); const r2 = await r.handle(b, "ip"); assert.equal(c, 1); assert.equal(r2.json.cached, true);
});
await t("provider disattivato via AI_DISABLED_PROVIDERS", async () => {
  const r = await mk({ GROQ_API_KEYS: "a", AI_DISABLED_PROVIDERS: "groq" }, async () => ok()).handle(body, "ip"); assert.equal(r.json.error, "not_configured");
});
await t("NVIDIA ed extra provider OpenAI-compatibile", async () => {
  const urls: string[] = []; const f = async (u: string) => (urls.push(u), ok());
  await mk({ NVIDIA_API_KEYS: "n", AI_EXTRA_PROVIDERS: JSON.stringify([{ name: "x", url: "https://x.test/v1/chat/completions", keyEnv: "X", deep: "m" }]), X_API_KEYS: "k" }, f).handle({ ...body, tier: "deep" }, "ip");
  assert.ok(urls.length >= 1);
  const s = mk({ NVIDIA_API_KEYS: "n", X_API_KEYS: "k", AI_EXTRA_PROVIDERS: JSON.stringify([{ name: "x", url: "https://x.test", keyEnv: "X", deep: "m" }]) }, f).status();
  assert.deepEqual(s.providers.map((p) => p.name).sort(), ["nvidia", "x"]);
});
await t("rate limit per IP", async () => {
  const r = createRouter({ GROQ_API_KEYS: "a", RATE_LIMIT_PER_MIN: "2" }, { fetchImpl: (async () => ok()) as any });
  await r.handle(body, "z"); await r.handle(body, "z"); const x = await r.handle(body, "z"); assert.equal(x.json.error, "rate_limited");
});
await t("cap giornaliero", async () => {
  const r = createRouter({ GROQ_API_KEYS: "a", AI_DAILY_CAP: "1", RATE_LIMIT_PER_MIN: "99" }, { fetchImpl: (async () => ok()) as any });
  await r.handle(body, "a"); const x = await r.handle(body, "b"); assert.equal(x.json.error, "daily_cap");
});
await t("cooldown scade col tempo (orologio finto)", async () => {
  let clock = 1_000_000, mode = 429; const f = async () => mode === 429 ? res(429, {}, { "retry-after": "10" }) : ok("tornato");
  const r = mk({ GROQ_API_KEYS: "a" }, f, () => clock);
  assert.equal((await r.handle(body, "ip")).status, 503);
  mode = 200; assert.equal((await r.handle(body, "ip")).status, 503, "ancora in cooldown");
  clock += 400_000; assert.equal((await r.handle(body, "ip")).json.text, "tornato");
});
await t("quota giornaliera -> cooldown lungo; classificazione tier", () => {
  assert.ok(cooldownFor(429, "Rate limit per day exceeded", 0) >= 6 * 3600e3); assert.equal(cooldownFor(401, "", 0), 24 * 3600e3);
  assert.equal(classify([{ role: "user", content: "x" }]), "fast"); assert.equal(classify([{ role: "user", content: "x".repeat(900) }]), "deep");
});
await t("status() non espone chiavi", () => { const s = JSON.stringify(mk({ GROQ_API_KEYS: "TOPSECRET" }, async () => ok()).status()); assert.ok(!s.includes("TOPSECRET")); });
await t("provider senza chiave: solo con AI_ENABLE_KEYLESS=1, senza header Authorization", async () => {
  assert.equal((await mk({}, async () => ok()).handle(body, "ip")).json.error, "not_configured");
  let auth: any = "x"; const r = await mk({ AI_ENABLE_KEYLESS: "1" }, async (_u: string, i: any) => (auth = i.headers.Authorization, ok("libero"))).handle(body, "ip");
  assert.equal(r.status, 200); assert.equal(auth, undefined);
});
await t("Cloudflare richiede CLOUDFLARE_ACCOUNT_ID e lo inserisce nell'URL", async () => {
  assert.ok(!mk({ CLOUDFLARE_API_KEYS: "k" }, async () => ok()).status().providers.some((p) => p.name === "cloudflare"));
  let url = ""; await mk({ CLOUDFLARE_API_KEYS: "k", CLOUDFLARE_ACCOUNT_ID: "ACC123" }, async (u: string) => (url = u, ok())).handle(body, "ip");
  assert.ok(url.includes("/accounts/ACC123/ai/v1/chat/completions"), url);
});
await t("rimuove i tag <think> e gestisce contenuto ad array", async () => {
  assert.equal((await mk({ GROQ_API_KEYS: "a" }, async () => ok("<think>ragiono</think>risposta")).handle(body, "ip")).json.text, "risposta");
  assert.equal((await mk({ GROQ_API_KEYS: "a" }, async () => res(200, { choices: [{ message: { content: [{ text: "a" }, { text: "b" }] } }] })).handle(body, "ip")).json.text, "ab");
});
await t("402 disattiva la chiave; tutti i 15 provider sono caricabili", async () => {
  const all: Record<string, string> = {}; for (const k of ["NVIDIA","GROQ","MISTRAL","GEMINI","OPENROUTER","KILO","ZAI","GITHUB","AGNES","AXFORGE","COHERE","LLM7","OVH","CEREBRAS"]) all[`${k}_API_KEYS`] = "k";
  assert.equal(mk({ ...all, CLOUDFLARE_API_KEYS: "k", CLOUDFLARE_ACCOUNT_ID: "a" }, async () => ok()).status().providers.length, 15);
  assert.equal(cooldownFor(402, "", 0), 24 * 3600e3);
});
import { aggregate, record, ipHash, usageEnabled } from "../netlify/lib/usage.ts";
await t("eventi di traffico: tentativi falliti + riga finale, senza chiavi", async () => {
  const f = async (u: string) => u.includes("groq") ? res(429) : ok("x");
  const r = await mk({ GROQ_API_KEYS: "SEGRETA", MISTRAL_API_KEYS: "m" }, f).handle({ ...body, tier: "deep" }, "ip");
  assert.equal(r.events.filter((e) => e.final).length, 1); assert.ok(!JSON.stringify(r.events).includes("SEGRETA"));
  const rl = createRouter({ GROQ_API_KEYS: "a", RATE_LIMIT_PER_MIN: "0" }, { fetchImpl: (async () => ok()) as any }); assert.equal((await rl.handle(body, "q")).events[0].err, "rate_limited");
});
await t("aggregate: richieste, utenti unici, provider, ore", () => {
  const now = Date.parse("2026-11-21T12:00:00Z"), iso = (h: number) => new Date(now - h * 36e5).toISOString();
  const rows = [
    { ts: iso(1), provider: "groq", model: "m", ok: true, ms: 200, err: null, cached: false, final: true, ip_hash: "a" },
    { ts: iso(1), provider: "gemini", model: "m", ok: false, ms: 50, err: "http_429", cached: false, final: false, ip_hash: "b" },
    { ts: iso(2), provider: "cache", model: "m", ok: true, ms: 0, err: null, cached: true, final: true, ip_hash: "b" },
    { ts: iso(30), provider: "groq", model: "m", ok: true, ms: 100, err: null, cached: false, final: true, ip_hash: "c" }];
  const a = aggregate(rows as any, now);
  assert.equal(a.last24h.requests, 2); assert.equal(a.last24h.cached, 1); assert.equal(a.last24h.unique, 2); assert.equal(a.last7d.requests, 3); assert.equal(a.last7d.unique, 3);
  assert.equal(a.providers.find((p) => p.name === "gemini")?.fails, 1); assert.equal(a.byHour.reduce((s, h) => s + h.requests, 0), 2); assert.equal(a.topErrors[0].err, "http_429");
});
await t("record scrive su Supabase solo se configurato e non fa mai fallire la richiesta", async () => {
  const calls: any[] = [], fx = (async (u: string, i: any) => (calls.push([u, i]), new Response("", { status: 201 }))) as any;
  await record({}, fx, [{ provider: "g", model: "m", kid: "k1", ok: true, ms: 1, err: null, cached: false, final: true }], "h"); assert.equal(calls.length, 0);
  const env = { VITE_SUPABASE_URL: "https://p.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "svc" }; assert.ok(usageEnabled(env));
  await record(env, fx, [{ provider: "g", model: "m", kid: "k1", ok: true, ms: 1, err: null, cached: false, final: true }], "h");
  assert.ok(calls[0][0].endsWith("/rest/v1/ai_usage")); assert.ok(!calls[0][1].body.includes("svc"));
  await record(env, (async () => { throw new Error("rete"); }) as any, [{ provider: "g", model: "m", kid: "k", ok: true, ms: 1, err: null, cached: false, final: true }], "h");
  assert.notEqual(await ipHash("1.2.3.4", "s"), "1.2.3.4"); assert.equal((await ipHash("1.2.3.4", "s")).length, 12);
});
await t("immagini: solo provider con visione; senza, errore no_vision (il client ripiega sull'OCR)", async () => {
  const img = { messages: [{ role: "user", content: [{ type: "text", text: "leggi" }, { type: "image_url", image_url: { url: "data:image/jpeg;base64,AAAA" } }] }] };
  const urls: string[] = []; const f = async (u: string, i: any) => (urls.push(u), assert.ok(Array.isArray(JSON.parse(i.body).messages[0].content)), ok("testo letto"));
  const r = await mk({ GEMINI_API_KEYS: "g", GROQ_API_KEYS: "q" }, f).handle(img, "ip");
  assert.equal(r.json.text, "testo letto"); assert.ok(urls.every((u) => u.includes("generativelanguage")), "solo Gemini per le immagini");
  assert.equal((await mk({ GROQ_API_KEYS: "q" }, f).handle(img, "ip")).json.error, "no_vision");
  assert.equal((await mk({ GROQ_API_KEYS: "q", AI_VISION_PROVIDERS: "groq,gemini" }, f).handle(img, "ip")).status, 200);
  const bad = { messages: [{ role: "user", content: [{ type: "image_url", image_url: { url: "http://evil/x.png" } }] }] };
  let body = ""; await mk({ GEMINI_API_KEYS: "g" }, async (_u: string, i: any) => (body = i.body, ok())).handle(bad, "ip2"); assert.ok(!body.includes("evil"), "URL remoti non ammessi");
});
import { verifyUser, authRequired } from "../netlify/lib/auth.ts";
await t("verifica dell'account lato server (token Supabase)", async () => {
  const env = { VITE_SUPABASE_URL: "https://p.supabase.co", VITE_SUPABASE_PUBLISHABLE_KEY: "pk" }; let calls = 0;
  const good = (async (u: string, i: any) => { calls++; assert.ok(u.endsWith("/auth/v1/user")); assert.equal(i.headers.Authorization, "Bearer tok1"); return res(200, { id: "user-1" }); }) as any;
  assert.equal(await verifyUser(env, good, "tok1"), "user-1"); assert.equal(await verifyUser(env, good, "tok1"), "user-1"); assert.equal(calls, 1, "seconda verifica da cache");
  assert.equal(await verifyUser(env, (async () => res(401)) as any, "tokBAD"), null);
  assert.equal(await verifyUser(env, good, ""), null); assert.equal(await verifyUser({}, good, "tok1"), null);
  assert.equal(await verifyUser(env, (async () => { throw new Error("rete"); }) as any, "tokX"), null);
  assert.ok(authRequired(env)); assert.ok(!authRequired({})); assert.ok(!authRequired({ ...env, AI_REQUIRE_AUTH: "0" })); assert.ok(authRequired({ AI_REQUIRE_AUTH: "1" }));
});
console.log(`\n${n} test router: OK`);

// ultima spiaggia: con tutti gli slot in pausa breve si riprova comunque; con quota giornaliera esaurita no
{
  let t = 1_000_000, n = 0;
  const r = mk({ GROQ_API_KEYS: "a", GROQ_MODELS: "m1", GROQ_FAST_MODELS: "m1" }, async () => (++n <= 2 ? new Response("", { status: 500 }) : ok()), () => t);
  const big = { messages: [{ role: "user", content: "x".repeat(500) }] };
  assert.equal((await r.handle(big, "u")).status, 503);
  const second = await r.handle({ ...big, cache: false }, "u");
  assert.equal(second.status, 200, "ultima spiaggia: riprova lo slot in pausa breve");
  let m = 0;
  const q = mk({ GROQ_API_KEYS: "a", GROQ_MODELS: "m1", GROQ_FAST_MODELS: "m1" }, async () => { m++; return new Response("quota per day exhausted", { status: 429 }); }, () => t);
  const r1 = await q.handle(big, "u"); const primi = m;
  assert.equal(r1.status, 503); assert.ok(r1.json.retryAfter > 3600, "retryAfter segnala la pausa lunga");
  await q.handle({ ...big, cache: false }, "u");
  assert.equal(m, primi, "quota giornaliera: nessun nuovo tentativo");
  console.log("test ultima spiaggia: OK");
}
