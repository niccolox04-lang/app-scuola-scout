import { timingSafeEqual } from "node:crypto";
import { verifyWithEmail } from "../lib/auth.ts";
// Pannello amministratore. Accesso con: (a) il tuo account (ADMIN_EMAIL) oppure (b) il token ADMIN_TOKEN. Altrimenti 404.
const env = process.env as Record<string, string | undefined>;
const H = { "Content-Type": "application/json" };
const STATUS = ["pending", "approved", "suspended", "rejected"];
const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };
const sb = () => {
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || "").replace(/\/$/, ""), key = env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!url || !key) return null;
  return { url, h: (key.startsWith("sb_") ? { apikey: key } : { apikey: key, Authorization: `Bearer ${key}` }) as Record<string, string> };
};
async function isAdmin(req: Request): Promise<boolean> {
  const t = env.ADMIN_TOKEN, got = req.headers.get("x-admin-token") || "";
  if (t && got && same(got, t)) return true;
  const me = (env.ADMIN_EMAIL || "").trim().toLowerCase();
  if (!me) return false;
  const who = await verifyWithEmail(env, fetch, (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, ""));
  return !!who && who.email.toLowerCase() === me;
}
export default async (req: Request) => {
  if (!(await isAdmin(req))) return new Response("{}", { status: 404, headers: H });
  const c = sb();
  if (!c) return new Response(JSON.stringify({ error: "not_configured" }), { status: 503, headers: H });
  if (req.method === "GET") {
    const r = await fetch(`${c.url}/rest/v1/tutor_profiles?select=user_id,alias,subjects,levels,bio,price_info,mode,available,status,created_at&order=created_at.desc&limit=300`, { headers: c.h });
    return new Response(await r.text(), { status: r.ok ? 200 : 502, headers: H });
  }
  if (req.method === "POST") {
    let b: { user_id?: unknown; status?: unknown };
    try { b = await req.json(); } catch { return new Response(JSON.stringify({ error: "bad_request" }), { status: 400, headers: H }); }
    const id = String(b.user_id ?? ""), st = String(b.status ?? "");
    if (!/^[0-9a-f-]{36}$/i.test(id) || !STATUS.includes(st)) return new Response(JSON.stringify({ error: "bad_request" }), { status: 400, headers: H });
    const r = await fetch(`${c.url}/rest/v1/tutor_profiles?user_id=eq.${id}`, { method: "PATCH", headers: { ...c.h, "Content-Type": "application/json", Prefer: "return=representation" }, body: JSON.stringify({ status: st }) });
    const rows = await r.json().catch(() => []);
    if (!r.ok || !Array.isArray(rows) || rows.length === 0) return new Response(JSON.stringify({ error: "not_found_or_failed" }), { status: 502, headers: H });
    return new Response(JSON.stringify({ ok: true, status: st }), { headers: H });
  }
  return new Response(JSON.stringify({ error: "method" }), { status: 405, headers: H });
};
export const config = { path: "/api/admin" };
