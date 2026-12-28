// Il sito principale (cav-hub) la chiama dopo il login per aprire un'app.
// POST { app } -> { code }  (codice monouso, valido 60 secondi, salvato solo come hash)
// RIPRISTINATO dal sorgente remoto (v1, 11/12/2026): la versione remota e' quella attiva; non ripubblicare senza verifica.
// Nota: il codice attuale dell'Hub usa la RPC passaggio_richiedi; questa funzione resta per compatibilita' e rollback.
import { json, preflight, rpc, utente, sha256, APPS } from "../_shared/http.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return preflight(req);
  if (req.method !== "POST") return json(req, { error: "method" }, 405);

  const u = await utente(req);
  if (!u) return json(req, { error: "auth_required" }, 401);

  let app = "";
  try { app = (await req.json()).app; } catch { /* sotto */ }
  if (!APPS.includes(app)) return json(req, { error: "bad_request" }, 400);

  // Niente app senza classe e sezione: il controllo è sul server, non nel browser
  const completo = await rpc<boolean>("profilo_completo_per", { p_uid: u.id });
  if (!completo) return json(req, { error: "profilo_incompleto" }, 403);

  const code = crypto.randomUUID() + crypto.randomUUID().slice(0, 8);
  await rpc("passaggio_crea", { p_hash: await sha256(code), p_profilo: u.id, p_app: app });
  return json(req, { code });
});
