import { verifyWithEmail } from "../lib/auth.ts";
import { encryptKey, keysReady, restFor, USER_KEY_PROVIDERS } from "../lib/keys.ts";
// Gestione delle chiavi API personali. Non restituisce mai una chiave: solo le ultime 4 cifre.
const env = process.env as Record<string, string | undefined>;
const H = { "Content-Type": "application/json" };
const j = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: H });

export default async (req: Request) => {
  const who = await verifyWithEmail(env, fetch, (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, ""));
  if (!who) return j({ error: "auth_required" }, 401);
  if (!keysReady(env)) return j({ error: "not_configured" }, 503);
  const c = restFor(env);
  if (!c) return j({ error: "not_configured" }, 503);
  const base = `${c.url}/rest/v1/user_api_keys`;

  if (req.method === "GET") {
    const r = await fetch(`${base}?select=provider,key_last4,updated_at&user_id=eq.${who.id}`, { headers: c.h });
    return j(r.ok ? await r.json() : [], r.ok ? 200 : 502);
  }
  if (req.method === "POST") {
    let b: { provider?: unknown; key?: unknown };
    try { b = await req.json(); } catch { return j({ error: "bad_request" }, 400); }
    const provider = String(b.provider ?? ""), key = String(b.key ?? "").trim();
    if (!(USER_KEY_PROVIDERS as readonly string[]).includes(provider)) return j({ error: "bad_provider" }, 400);
    if (key.length < 8 || key.length > 300 || /\s/.test(key)) return j({ error: "bad_key" }, 400);
    const r = await fetch(`${base}?on_conflict=user_id,provider`, {
      method: "POST", headers: { ...c.h, "Content-Type": "application/json", Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({ user_id: who.id, provider, key_enc: encryptKey(env, key), key_last4: key.slice(-4), updated_at: new Date().toISOString() }),
    });
    return r.ok ? j({ ok: true, last4: key.slice(-4) }) : j({ error: "save_failed" }, 502);
  }
  if (req.method === "DELETE") {
    let b: { provider?: unknown };
    try { b = await req.json(); } catch { return j({ error: "bad_request" }, 400); }
    const provider = String(b.provider ?? "");
    if (!(USER_KEY_PROVIDERS as readonly string[]).includes(provider)) return j({ error: "bad_provider" }, 400);
    const r = await fetch(`${base}?user_id=eq.${who.id}&provider=eq.${provider}`, { method: "DELETE", headers: c.h });
    return r.ok ? j({ ok: true }) : j({ error: "delete_failed" }, 502);
  }
  return j({ error: "method" }, 405);
};
export const config = { path: "/api/keys" };
