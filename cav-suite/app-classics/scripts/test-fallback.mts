// Test SIMULATI (fetch finto) dei casi di fallback: nessuna chiamata di rete reale, nessuna chiave vera.
import assert from "node:assert";
import { createRouter } from "../netlify/lib/router.ts";

const origLog = console.log; console.log = () => {};
const body = { messages: [{ role: "user", content: "ciao" }] };
const ok = (t: string) => new Response(JSON.stringify({ choices: [{ message: { content: t } }] }), { status: 200 });
const err = (s: number, h: Record<string, string> = {}) => new Response("x", { status: s, headers: h });
const env = { GROQ_API_KEYS: "g1", MISTRAL_API_KEYS: "m1" };
let n = 0; const done = (m: string) => { n++; origLog("ok -", m); };

// 1) provider primario risponde
{
  const r = createRouter(env, { fetchImpl: (async () => ok("A")) as any });
  const x = await r.handle(body, "ip1"); assert.equal(x.status, 200); assert.equal(x.json.text, "A"); done("provider primario");
}
// 2) primo provider 500 -> passa al successivo
{
  const urls: string[] = [];
  const f = (async (u: string) => { urls.push(u); return urls.length === 1 ? err(500) : ok("B"); }) as any;
  const x = await createRouter(env, { fetchImpl: f }).handle(body, "ip2");
  assert.equal(x.status, 200); assert.equal(x.json.text, "B"); assert(x.json.attempts >= 2); done("fallback sul provider successivo dopo 500");
}
// 3) timeout (fetch che non risponde finché non viene abortito) -> passa oltre
{
  let t = 0;
  const f = (async (_u: string, o: any) => { if (t++ === 0) return new Promise((_, rej) => o.signal.addEventListener("abort", () => rej(Object.assign(new Error("abort"), { name: "AbortError" })))); return ok("C"); }) as any;
  const x = await createRouter(env, { fetchImpl: f }).handle(body, "ip3");
  assert.equal(x.status, 200); assert.equal(x.json.text, "C"); assert(x.events.some((e) => e.err === "timeout")); done("timeout -> fallback (attende ~10 s reali)");
}
// 4) 429 con retry-after: rispettato, si passa al successivo
{
  let t = 0; const f = (async () => (t++ === 0 ? err(429, { "retry-after": "30" }) : ok("D"))) as any;
  const x = await createRouter(env, { fetchImpl: f }).handle(body, "ip4"); assert.equal(x.json.text, "D"); done("rate limit 429 -> fallback");
}
// 5) chiave non valida (401): messa in pausa 24 h, non riprovata
{
  let t = 0, calls = 0; const now = () => 1000 + t;
  const f = (async (u: string) => { calls++; return u.includes("groq") ? err(401) : ok("E"); }) as any;
  const r = createRouter({ GROQ_API_KEYS: "bad" , MISTRAL_API_KEYS: "m1" }, { fetchImpl: f, now });
  await r.handle(body, "ip5"); const c1 = calls; await r.handle({ messages: [{ role: "user", content: "altro" }] }, "ip5");
  const groqRetry = calls - c1; assert.equal(groqRetry, 1, "la chiave 401 non deve essere riprovata"); done("chiave non valida 401 -> esclusa");
}
// 6) tutti non disponibili -> 503 con retryAfter
{
  const x = await createRouter(env, { fetchImpl: (async () => err(500)) as any }).handle(body, "ip6");
  assert.equal(x.status, 503); assert.equal(x.json.error, "all_providers_failed"); assert(x.json.retryAfter >= 1); done("tutti non disponibili -> 503 + retryAfter");
}
// 7) risposta malformata -> passa oltre
{
  let t = 0; const f = (async () => (t++ === 0 ? new Response("{}", { status: 200 }) : ok("F"))) as any;
  const x = await createRouter(env, { fetchImpl: f }).handle(body, "ip7"); assert.equal(x.json.text, "F"); done("risposta malformata -> fallback");
}
// 8) errore di rete (fetch lancia) -> passa oltre
{
  let t = 0; const f = (async () => { if (t++ === 0) throw new TypeError("network"); return ok("G"); }) as any;
  const x = await createRouter(env, { fetchImpl: f }).handle(body, "ip8"); assert.equal(x.json.text, "G"); done("errore di rete -> fallback");
}
// 9) nessuna chiave configurata -> 503 not_configured
{
  const x = await createRouter({}, { fetchImpl: (async () => ok("x")) as any }).handle(body, "ip9"); assert.equal(x.status, 503); assert.equal(x.json.error, "not_configured"); done("nessuna chiave -> not_configured");
}
console.log = origLog; console.log(`${n} test fallback simulati: OK`);
