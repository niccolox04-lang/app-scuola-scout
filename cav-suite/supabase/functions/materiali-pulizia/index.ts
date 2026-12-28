// Pulizia dei file orfani di CAV Materials (oggetti nello Storage senza alcun record), dopo almeno 7 giorni.
// Pianificata ogni notte dal database (migrazione 028). La chiave in x-pulizia-secret vive solo nel Vault: mai nei log o nel frontend.
//   senza ?esegui=1 -> prova a secco (elenca e registra, non cancella)   |   con ?esegui=1 -> cancella (max 100 per volta)
import { env, sbUrl, rpc } from "../_shared/http.ts";
import { eseguiPulizia, type Deps } from "./handler.ts";

const h = () => ({ apikey: env("SUPABASE_SERVICE_ROLE_KEY"), Authorization: `Bearer ${env("SUPABASE_SERVICE_ROLE_KEY")}`, "Content-Type": "application/json" });
const depsPer = (esecuzione: string): Deps => ({
  orfani: async () => (await rpc<{ percorso: string; dimensione: number }[]>("materiali_orfani", { p_giorni: 7 })),
  conteggio: async () => { const c = await rpc<{ oggetti: number }>("materiali_conteggio_oggetti", {}); return { oggetti: Number(c.oggetti) }; },
  // RPC e non lettura diretta delle tabelle: service_role non ha SELECT su materiali_materiali/versioni
  haRecord: async (p) => {
    const r = await fetch(`${sbUrl()}/rest/v1/rpc/materiali_ha_record`, { method: "POST", headers: h(), body: JSON.stringify({ p_percorso: p }), signal: AbortSignal.timeout(15_000) });
    if (!r.ok) throw new Error("verifica record non riuscita"); // nel dubbio non si cancella
    const esito = await r.json();
    if (typeof esito !== "boolean") throw new Error("risposta inattesa dal database"); // risposta anomala: nel dubbio non si cancella
    return esito;
  },
  rimuovi: async (p) => { const r = await fetch(`${sbUrl()}/storage/v1/object/materiali/${p.split("/").map(encodeURIComponent).join("/")}`, { method: "DELETE", headers: h(), signal: AbortSignal.timeout(15_000) }); return { ok: r.ok, stato: r.status }; },
  log: async (azione, percorso, dim, esito, dettaglio) => { await rpc("materiali_pulizia_registra", { p_esecuzione: esecuzione, p_azione: azione, p_percorso: percorso, p_dimensione: dim, p_esito: esito, p_dettaglio: dettaglio }); },
});

Deno.serve(async (req) => {
  const risposta = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
  const dato = req.headers.get("x-pulizia-secret") ?? "";
  // verifica nel database: in caso di dubbio o errore si nega
  if (req.method !== "POST" || !dato || (await rpc<boolean>("materiali_pulizia_chiave_ok", { p_chiave: dato }).catch(() => false)) !== true) return risposta({ error: "non_autorizzato" }, 401);
  const q = new URL(req.url).searchParams, esecuzione = crypto.randomUUID();
  const deps = depsPer(esecuzione);
  try {
    const rapporto = await eseguiPulizia(deps, q.get("esegui") === "1", q.get("forza") === "1");
    // una riga per ogni esecuzione, anche senza orfani: cosi' si vede che il cron sta girando
    await deps.log("riepilogo", null, rapporto.byte_liberati, rapporto.errori || rapporto.interrotto ? "errore" : "ok", `esegui=${rapporto.esegui} individuati=${rapporto.individuati} rimossi=${rapporto.rimossi} saltati=${rapporto.saltati} errori=${rapporto.errori}`);
    return risposta({ esecuzione, ...rapporto });
  } catch { return risposta({ error: "interno" }, 500); }
});
