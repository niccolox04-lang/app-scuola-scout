// Registro e statistiche del traffico su Supabase via REST (nessuna dipendenza). Richiede SUPABASE_SERVICE_ROLE_KEY lato server.
import type { Env, Ev } from "./router.ts";
type Row = { ts: string; provider: string | null; model: string | null; ok: boolean; ms: number | null; err: string | null; cached: boolean; final: boolean; ip_hash: string | null };
const cfg = (env: Env) => { const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || "").replace(/\/$/, ""), key = env.SUPABASE_SERVICE_ROLE_KEY; return url && key ? { url, h: (key.startsWith("sb_") ? { apikey: key } : { apikey: key, Authorization: `Bearer ${key}` }) as Record<string, string> } : null; };
export const usageEnabled = (env: Env) => !!cfg(env);

export async function ipHash(ip: string, salt: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${salt}|${ip}`));
  return [...new Uint8Array(d)].slice(0, 6).map((b) => b.toString(16).padStart(2, "0")).join("");
}
export async function record(env: Env, fx: typeof fetch, events: Ev[], hash: string, now = Date.now()) {
  const c = cfg(env); if (!c || !events.length) return;
  try {
    await fx(`${c.url}/rest/v1/ai_usage`, { method: "POST", headers: { ...c.h, "Content-Type": "application/json", Prefer: "return=minimal" }, body: JSON.stringify(events.map((e) => ({ ...e, ip_hash: hash }))) });
    if (Math.random() < 0.01) await fx(`${c.url}/rest/v1/ai_usage?ts=lt.${new Date(now - 30 * 864e5).toISOString()}`, { method: "DELETE", headers: c.h }); // conserva 30 giorni
  } catch { /* il monitoraggio non deve mai rompere la richiesta */ }
}

export function aggregate(rows: Row[], now = Date.now()) {
  const win = (ms: number) => { const r = rows.filter((x) => now - Date.parse(x.ts) < ms), f = r.filter((x) => x.final);
    return { requests: f.length, ok: f.filter((x) => x.ok).length, cached: f.filter((x) => x.cached).length, failed: f.filter((x) => !x.ok).length, unique: new Set(r.map((x) => x.ip_hash).filter(Boolean)).size }; };
  const d1 = rows.filter((x) => now - Date.parse(x.ts) < 864e5), byProv: Record<string, { attempts: number; fails: number; ms: number; okN: number }> = {};
  for (const x of d1) if (x.provider && !["-", "cache"].includes(x.provider)) { const p = (byProv[x.provider] ??= { attempts: 0, fails: 0, ms: 0, okN: 0 }); p.attempts++; if (!x.ok) p.fails++; else { p.okN++; p.ms += x.ms ?? 0; } }
  const byHour = Array.from({ length: 24 }, (_, i) => ({ hoursAgo: 23 - i, requests: 0 }));
  for (const x of d1) if (x.final) { const h = Math.min(23, Math.floor((now - Date.parse(x.ts)) / 36e5)); byHour[23 - h].requests++; }
  const errs: Record<string, number> = {}; for (const x of d1) if (x.err) errs[x.err] = (errs[x.err] ?? 0) + 1;
  return { last24h: win(864e5), last7d: win(7 * 864e5),
    providers: Object.entries(byProv).map(([name, p]) => ({ name, attempts: p.attempts, fails: p.fails, avgMs: p.okN ? Math.round(p.ms / p.okN) : null })).sort((a, b) => b.attempts - a.attempts),
    byHour, topErrors: Object.entries(errs).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([err, n]) => ({ err, n })) };
}
export async function fetchStats(env: Env, fx: typeof fetch, now = Date.now()) {
  const c = cfg(env); if (!c) return null;
  const rows: Row[] = [], since = new Date(now - 7 * 864e5).toISOString();
  for (let page = 0; page < 10; page++) { // Supabase limita a 1000 righe per richiesta: si pagina
    const r = await fx(`${c.url}/rest/v1/ai_usage?select=ts,provider,model,ok,ms,err,cached,final,ip_hash&ts=gte.${since}&order=ts.desc`, { headers: { ...c.h, Range: `${page * 1000}-${page * 1000 + 999}` } });
    if (!r.ok) throw new Error(`stats_http_${r.status}`); const part = (await r.json()) as Row[]; rows.push(...part); if (part.length < 1000) break;
  }
  let usersSynced: number | null = null;
  try { const u = await fx(`${c.url}/rest/v1/user_state?select=user_id`, { headers: { ...c.h, Prefer: "count=exact", Range: "0-0" } }); usersSynced = Number(u.headers.get("content-range")?.split("/")[1]) || 0; } catch { /* opzionale */ }
  let ratings: { count: number; avg: number | null } | null = null;
  try { const rr = await fx(`${c.url}/rest/v1/ratings?select=stars`, { headers: c.h }); if (rr.ok) { const a = (await rr.json()) as { stars: number }[]; ratings = { count: a.length, avg: a.length ? Math.round((a.reduce((x, y) => x + y.stars, 0) / a.length) * 10) / 10 : null }; } } catch { /* opzionale */ }
  // Quota di oggi (dalla mezzanotte UTC), letta dalla vista v_quota_oggi su Supabase
  let quotaToday: { provider: string; richieste_riuscite: number; tentativi: number; errori: number }[] = [];
  try { const q = await fx(`${c.url}/rest/v1/v_quota_oggi?select=provider,richieste_riuscite,tentativi,errori`, { headers: c.h }); if (q.ok) quotaToday = await q.json(); } catch { /* opzionale */ }
  return { ...aggregate(rows, now), usersSynced, ratings, quotaToday, sampled: rows.length >= 10000 };
}
