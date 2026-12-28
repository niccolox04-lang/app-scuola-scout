// Ogni app la chiama con il codice ricevuto dal sito principale.
// POST { code, app, verificatore } -> { token_hash, type }  (il client chiama verifyOtp e ottiene la sessione)
import { json, preflight, rpc, env, sbUrl, sha256, APPS } from "../_shared/http.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return preflight(req);
  if (req.method !== "POST") return json(req, { error: "method" }, 405);

  // Solo i server delle app: senza una chiave ben formata la richiesta finisce qui, senza toccare il database
  const chiave = req.headers.get("x-cav-server") ?? "";
  if (!/^[0-9a-f]{64}$/.test(chiave)) return json(req, { error: "invalid_or_expired" }, 401);

  let body: any;
  try { body = await req.json(); } catch { return json(req, { error: "bad_request" }, 400); }
  if (!APPS.includes(body?.app) || typeof body?.code !== "string" || body.code.length > 200
      || typeof body?.verificatore !== "string" || !/^[0-9a-f]{64}$/.test(body.verificatore))
    return json(req, { error: "bad_request" }, 400);

  // Una sola volta, entro 60 secondi, per l'app indicata e solo dal browser che ha chiesto il codice (verificato dal database)
  const esito = await rpc<{ profilo: string | null; limite: boolean }>("passaggio_consuma", {
    p_hash: await sha256(body.code), p_app: body.app, p_verificatore: body.verificatore,
    p_chiave: chiave, p_ip: (req.headers.get("x-cav-ip") ?? "").slice(0, 64),
  });
  if (esito.limite) return json(req, { error: "troppe_richieste" }, 429);
  const profilo = esito.profilo;
  if (!profilo) return json(req, { error: "invalid_or_expired" }, 401);

  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  const h = { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
  const ur = await fetch(`${sbUrl()}/auth/v1/admin/users/${profilo}`, { headers: h });
  if (!ur.ok) return json(req, { error: "service_unavailable" }, 503);
  const email = ((await ur.json()) as { email?: string }).email;
  if (!email) return json(req, { error: "service_unavailable" }, 503);

  // Link di accesso generato dal server: nessuna mail viene inviata
  const lr = await fetch(`${sbUrl()}/auth/v1/admin/generate_link`, {
    method: "POST", headers: h, body: JSON.stringify({ type: "magiclink", email }),
  });
  if (!lr.ok) return json(req, { error: "service_unavailable" }, 503);
  const link = (await lr.json()) as { hashed_token?: string; properties?: { hashed_token?: string } };
  const token_hash = link.hashed_token ?? link.properties?.hashed_token;
  if (!token_hash) return json(req, { error: "service_unavailable" }, 503);

  return json(req, { token_hash, type: "magiclink" });
});
