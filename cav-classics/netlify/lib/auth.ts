// Verifica lato server dell'account Supabase: il token di sessione inviato dal browser viene controllato presso Supabase Auth.
type Env = Record<string, string | undefined>;
const cache = new Map<string, { id: string; exp: number }>();
const cfg = (env: Env) => ({ url: (env.SUPABASE_URL || env.VITE_SUPABASE_URL || "").replace(/\/$/, ""), key: env.VITE_SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_PUBLISHABLE_KEY || "" });
// Richiesto di default quando Supabase e' configurato; AI_REQUIRE_AUTH=0 lo spegne, =1 lo forza.
export const authRequired = (env: Env) => env.AI_REQUIRE_AUTH === "1" || (env.AI_REQUIRE_AUTH !== "0" && !!cfg(env).url && !!cfg(env).key);
export async function verifyUser(env: Env, fx: typeof fetch, token: string, now = Date.now()): Promise<string | null> {
  const { url, key } = cfg(env);
  if (!url || !key || !token) return null;
  const c = cache.get(token); if (c && c.exp > now) return c.id;
  try {
    const r = await fx(`${url}/auth/v1/user`, { headers: { apikey: key, Authorization: `Bearer ${token}` } });
    if (!r.ok) return null;
    const u: any = await r.json(); if (!u?.id) return null;
    if (cache.size > 500) cache.clear(); cache.set(token, { id: String(u.id), exp: now + 60_000 });
    return String(u.id);
  } catch { return null; }
}

// Come verifyUser, ma restituisce anche l'email: serve a riconoscere l'account amministratore.
export async function verifyWithEmail(env: Env, fx: typeof fetch, token: string): Promise<{ id: string; email: string } | null> {
  const { url, key } = cfg(env);
  if (!url || !key || !token) return null;
  try {
    const r = await fx(`${url}/auth/v1/user`, { headers: { apikey: key, Authorization: `Bearer ${token}` } });
    if (!r.ok) return null;
    const u: any = await r.json();
    return u?.id && u?.email ? { id: String(u.id), email: String(u.email) } : null;
  } catch { return null; }
}
