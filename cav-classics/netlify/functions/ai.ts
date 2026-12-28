import { createRouter } from "../lib/router.ts";
import { fetchStats, ipHash, record } from "../lib/usage.ts";
import { authRequired, verifyUser } from "../lib/auth.ts";
import { loadOwnKeys } from "../lib/keys.ts";
const env = process.env as Record<string, string | undefined>, router = createRouter(env), H = { "Content-Type": "application/json" };
export default async (req: Request) => {
  if (req.method === "GET") { // diagnostica e traffico: solo con ADMIN_TOKEN corretto, altrimenti 404
    const t = env.ADMIN_TOKEN;
    if (!t || req.headers.get("x-admin-token") !== t) return new Response("{}", { status: 404, headers: H });
    let db = null, dbError: string | null = null;
    try { db = await fetchStats(env, fetch); } catch (e) { dbError = e instanceof Error ? e.message : "errore"; }
    return new Response(JSON.stringify({ live: router.status(), db, dbError }), { headers: H });
  }
  if (req.method !== "POST") return new Response(JSON.stringify({ error: "method" }), { status: 405, headers: H });
  const ip = req.headers.get("x-nf-client-connection-ip") || req.headers.get("x-forwarded-for") || "anon";
  // Account obbligatorio: senza un token di sessione valido niente AI (e il limite di richieste e' per utente, non per IP)
  let who = ip;
  if (authRequired(env)) {
    const uid = await verifyUser(env, fetch, (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, ""));
    if (!uid) return new Response(JSON.stringify({ error: "auth_required" }), { status: 401, headers: H });
    who = `u:${uid}`;
  }
  let body: unknown; try { body = await req.json(); } catch { return new Response(JSON.stringify({ error: "bad_request" }), { status: 400, headers: H }); }
  const own = who.startsWith("u:") ? await loadOwnKeys(env, fetch, who.slice(2)) : [];
  const { events, ...r } = await router.handle(body, who, own);
  await Promise.race([record(env, fetch, events, await ipHash(who, env.IP_SALT || "cav-classics")), new Promise((ok) => setTimeout(ok, 1500))]);
  return new Response(JSON.stringify(r.json), { status: r.status, headers: H });
};

// Percorso pubblico della funzione: non dipende da netlify.toml (che "netlify init" puo' sovrascrivere).
export const config = { path: "/api/ai" };
