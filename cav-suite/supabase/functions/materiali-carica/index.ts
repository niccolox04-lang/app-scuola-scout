// Upload ed eliminazione controllati di CAV Materials. Sempre POST con Authorization: Bearer <JWT utente>.
//   multipart: `file` + `scheda` (JSON {titolo, descrizione, materia, tag, visibilita}) -> { id, percorso, mime, dimensione, file_nome }
//   JSON {azione: "elimina", id} -> { eliminato, file_rimossi, file_rimasti }
import { env, json, preflight, rpc, sbUrl, utente } from "../_shared/http.ts";
import { gestisci, type Deps } from "./handler.ts";

const h = () => ({ apikey: env("SUPABASE_SERVICE_ROLE_KEY"), Authorization: `Bearer ${env("SUPABASE_SERVICE_ROLE_KEY")}` });
// con il token dell'utente: il database applica le sue regole
const comeUtente = (token: string, extra: Record<string, string> = {}) => ({ apikey: env("SUPABASE_ANON_KEY"), Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...extra });
const url = (p: string) => `${sbUrl()}/storage/v1/object/materiali/${p.split("/").map(encodeURIComponent).join("/")}`;
const rest = (p: string) => `${sbUrl()}/rest/v1/${p}`;
const t = () => AbortSignal.timeout(15_000);

const deps: Deps = {
  utente,
  spazio: async (uid) => rpc("materiali_spazio_di", { p_uid: uid }),
  carica: async (p, bytes, mime) => {
    // timeout esplicito: uno Storage che non risponde non deve lasciare la richiesta appesa (un eventuale file caricato a meta' diventa orfano e lo ripulisce materiali-pulizia)
    try {
      const res = await fetch(url(p), { method: "POST", headers: { ...h(), "Content-Type": mime, "x-upsert": "false" }, body: bytes as Uint8Array<ArrayBuffer>, signal: AbortSignal.timeout(20_000) });
      return { ok: res.ok, stato: res.status, messaggio: res.ok ? undefined : (await res.text().catch(() => "")).slice(0, 200) };
    } catch { return { ok: false, stato: 504, messaggio: "timeout o connessione interrotta" }; }
  },
  rimuovi: async (p) => { const res = await fetch(url(p), { method: "DELETE", headers: h(), signal: t() }); return res.ok || res.status === 404; },
  registraFallito: async (uid, fase, motivo) => { await rpc("materiali_segnala_upload_fallito_di", { p_uid: uid, p_fase: fase, p_motivo: motivo }).catch(() => undefined); },
  crea: async (token, record) => {
    const res = await fetch(rest("materiali_materiali?select=id"), { method: "POST", headers: comeUtente(token, { Prefer: "return=representation" }), body: JSON.stringify(record), signal: t() });
    if (res.status >= 500) return { incerto: true };
    const j = await res.json().catch(() => null);
    if (res.ok) return j?.[0]?.id ? { id: j[0].id as string } : { incerto: true };
    // P0001 = messaggio scritto apposta per l'utente nei trigger; il resto non si espone
    return { messaggio: j?.code === "P0001" ? String(j.message) : undefined };
  },
  haRecord: async (p) => {
    const esito = await rpc<unknown>("materiali_ha_record", { p_percorso: p });
    if (typeof esito !== "boolean") throw new Error("risposta inattesa");
    return esito;
  },
  percorsi: async (token, id) => {
    const [m, v] = await Promise.all([
      fetch(rest(`materiali_materiali?id=eq.${id}&select=file_path`), { headers: comeUtente(token), signal: t() }),
      fetch(rest(`materiali_versioni?materiale_id=eq.${id}&select=file_path`), { headers: comeUtente(token), signal: t() }),
    ]);
    if (!m.ok || !v.ok) throw new Error("lettura non riuscita");
    const mat = await m.json() as { file_path: string }[];
    if (!mat.length) return null;
    return [...mat, ...(await v.json() as { file_path: string }[])].map((x) => x.file_path);
  },
  elimina: async (token, id) => {
    const res = await fetch(rest(`materiali_materiali?id=eq.${id}&select=id`), { method: "DELETE", headers: comeUtente(token, { Prefer: "return=representation" }), signal: t() });
    if (!res.ok) throw new Error("eliminazione non riuscita");
    return ((await res.json()) as unknown[]).length > 0;
  },
  adesso: () => Date.now(),
  casuale: () => crypto.randomUUID().slice(0, 8),
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return preflight(req);
  try { const x = await gestisci(req, deps); return json(req, x.corpo, x.stato); }
  catch { return json(req, { error: "interno", messaggio: "Errore del servizio. Riprova." }, 500); }
});
