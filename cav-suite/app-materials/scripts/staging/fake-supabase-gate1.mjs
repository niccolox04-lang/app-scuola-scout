// Finto Supabase LOCALE (solo 127.0.0.1) per provare test-metadata-size.mjs senza toccare il remoto. Avvio: node scripts/staging/fake-supabase-gate1.mjs  (stampa PORT n).
// Modi (variabili d-ambiente): QUOTA=A|B|C (quote ok / rifiuto al 7o / nessun rifiuto), D (size registrata errata), E (byte diversi); DELFAIL=1 (remove non cancella); NO026=1 (026 assente); UPSLOW=ms (upload lento).
import http from "node:http";
const MB = 1048576, Q = process.env.QUOTA ?? "A", uid = "11111111-1111-4111-8111-111111111111";
const objs = new Map(); // percorso -> {size, bytes}
const recs = new Map(); // id -> {id, owner_id, file_path, dimensione, mime, nascosto}
let n = 0;
const J = (res, code, b) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(b === undefined ? "" : JSON.stringify(b)); };
const body = (req) => new Promise((r) => { const a = []; req.on("data", (d) => a.push(d)); req.on("end", () => r(Buffer.concat(a))); });
const vis = () => [...objs.keys()].filter((p) => [...recs.values()].some((r) => r.file_path === p));
http.createServer(async (req, res) => {
  const u = new URL(req.url, "http://x"), p = u.pathname, b = await body(req);
  if (p === "/auth/v1/token") return J(res, 200, { access_token: "tok", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: "r", user: { id: uid, email: "sintetico-g1@lcavour.it", aud: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01" } });
  if (p === "/auth/v1/logout") return J(res, 204);
  if (p === "/functions/v1/materiali-carica") {
    if (req.method === "OPTIONS") return J(res, 204);
    if (process.env.NO026) { }
    if (process.env.UPSLOW) await new Promise((r) => setTimeout(r, +process.env.UPSLOW));
    const usato = [...objs.values()].reduce((a, o) => a + o.size, 0);
    const size = 3 * MB;
    if (Q === "A" && usato + size > 15 * MB) return J(res, 507, { error: "quota_utente", messaggio: "Spazio personale esaurito (15 MB)." });
    if (Q === "B" && usato > 15 * MB) return J(res, 507, { error: "quota", messaggio: "Spazio esaurito" });
    const perc = `${uid}/${Date.now()}_${++n}_f.txt`; objs.set(perc, { size: Q === "D" ? 1 : size });
    return J(res, 200, { percorso: perc, mime: "text/plain", dimensione: size, file_nome: "f.txt" });
  }
  if (p === "/rest/v1/rpc/materiali_nuova_versione") return process.env.NO026 ? J(res, 404, { message: "Could not find the function public.materiali_nuova_versione in the schema cache" }) : J(res, 403, { code: "42501", message: "permission denied for function materiali_nuova_versione" });
  if (p === "/rest/v1/materiali_materiali") {
    if (req.method === "GET") return J(res, 200, [...recs.values()].filter((r) => u.searchParams.get("owner_id") === "eq." + r.owner_id));
    if (req.method === "POST") { const d = JSON.parse(b); if (!objs.has(d.file_path)) return J(res, 400, { message: "File non trovato nello Storage" }); const r = { id: "rec" + (++n), ...d, dimensione: objs.get(d.file_path).size, mime: "text/plain" }; recs.set(r.id, r); return J(res, 201, r); }
    if (req.method === "DELETE") { const id = u.searchParams.get("id").slice(3); const had = recs.delete(id); return J(res, 200, had ? [{ id }] : []); }
  }
  if (p === "/storage/v1/object/list/materiali") return J(res, 200, vis().map((x) => ({ name: x.split("/").pop(), id: "o" + x, metadata: { size: objs.get(x).size } })));
  if (p === "/storage/v1/object/materiali" && req.method === "DELETE") { if (process.env.DELFAIL) return J(res, 200, []); const out = []; for (const x of JSON.parse(b).prefixes) if (vis().includes(x)) { objs.delete(x); out.push({ name: x }); } if (process.env.SLOWDEL) await new Promise((r) => setTimeout(r, +process.env.SLOWDEL)); return J(res, 200, out); }
  if (p.startsWith("/storage/v1/object/") && req.method === "GET") { const x = decodeURIComponent(p.replace(/^\/storage\/v1\/object\/(authenticated\/)?materiali\//, "")); const o = objs.get(x); if (!o) return J(res, 404, { error: "nf" }); res.writeHead(200); return res.end(Buffer.alloc(Q === "E" ? 5 : o.size, 65)); }
  J(res, 404, { error: "?", p });
}).listen(0, "127.0.0.1", function () { console.log("PORT " + this.address().port); });
setInterval(() => {}, 1 << 30);
