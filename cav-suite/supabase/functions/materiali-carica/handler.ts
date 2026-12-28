// Logica di `materiali-carica`, separata dall'ambiente per poterla provare con un backend simulato.
// Unico punto da cui un file entra nello Storage di Materials: verifica i byte, applica le quote, carica con service role
// e crea la scheda con i permessi dell'utente. Se la scheda non nasce il file viene tolto: niente orfani.
// Gestisce anche l'eliminazione: il database (con il token dell'utente) decide chi puo', il server toglie i file.
import { verificaBytes, MAX_FILE_BYTES } from "../_shared/formati.ts";

export const QUOTA_UTENTE = 15 * 1024 * 1024;
export const TETTO_TOTALE = 800 * 1024 * 1024;
const MAX_CORPO = MAX_FILE_BYTES + 256 * 1024; // il file piu' l'involucro multipart

export type Scheda = { titolo: string; descrizione: string; materia: string; tag: string[]; visibilita: "classe" | "istituto" };
export type Record_ = Scheda & { owner_id: string; file_path: string; file_nome: string; mime: string; dimensione: number };
export type Deps = {
  utente: (req: Request) => Promise<{ id: string; email: string } | null>;
  spazio: (uid: string) => Promise<{ usato_utente: number; usato_totale: number }>;
  carica: (percorso: string, bytes: Uint8Array, mime: string) => Promise<{ ok: boolean; stato: number; messaggio?: string }>;
  rimuovi: (percorso: string) => Promise<boolean>; // true = il file non c'e' piu'
  registraFallito: (uid: string, fase: string, motivo: string) => Promise<void>;
  // con il token dell'utente: valgono RLS e trigger. `incerto` = risposta persa, la scheda potrebbe esistere
  crea: (token: string, r: Record_) => Promise<{ id?: string; messaggio?: string; incerto?: boolean }>;
  haRecord: (percorso: string) => Promise<boolean>;
  percorsi: (token: string, id: string) => Promise<string[] | null>; // null = materiale non visibile
  elimina: (token: string, id: string) => Promise<boolean>; // false = il database non ha eliminato nulla
  adesso: () => number;
  casuale: () => string;
};
export type Risposta = { stato: number; corpo: Record<string, unknown> };
const r = (stato: number, corpo: Record<string, unknown>): Risposta => ({ stato, corpo });
const nomeSicuro = (n: string) => n.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9._-]+/g, "_").slice(-100) || "file";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function leggiScheda(testo: unknown): Scheda | null {
  if (typeof testo !== "string") return null;
  let s: Record<string, unknown>;
  try { s = JSON.parse(testo); } catch { return null; }
  if (!s || typeof s !== "object") return null;
  const titolo = typeof s.titolo === "string" ? s.titolo.trim().slice(0, 150) : "";
  const materia = typeof s.materia === "string" ? s.materia.trim().slice(0, 60) : "";
  if (!titolo || !materia || (s.visibilita !== "classe" && s.visibilita !== "istituto")) return null;
  const tag = (Array.isArray(s.tag) ? s.tag : []).filter((t): t is string => typeof t === "string").map((t) => t.trim().toLowerCase().slice(0, 40)).filter(Boolean).slice(0, 10);
  return { titolo, materia, tag, visibilita: s.visibilita, descrizione: typeof s.descrizione === "string" ? s.descrizione.trim().slice(0, 2000) : "" };
}

export async function gestisci(req: Request, d: Deps): Promise<Risposta> {
  if (req.method !== "POST") return r(405, { error: "method" });
  const u = await d.utente(req);
  if (!u) return r(401, { error: "auth_required", messaggio: "Sessione scaduta o account non confermato: accedi di nuovo." });
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if ((req.headers.get("content-type") ?? "").startsWith("application/json")) return eliminazione(req, d, token);

  const dichiarata = Number(req.headers.get("content-length") ?? "0");
  if (dichiarata > MAX_CORPO) return r(413, { error: "troppo_grande", messaggio: "Il file supera il limite di 5 MB." });

  let file: File | null = null, scheda: Scheda | null = null;
  try {
    const fd = await req.formData();
    const f = fd.get("file"); if (f instanceof File) file = f;
    scheda = leggiScheda(fd.get("scheda"));
  } catch { /* corpo interrotto o non valido */ }
  if (!file) return r(400, { error: "richiesta_non_valida", messaggio: "Upload non completato o richiesta non valida." });
  if (!scheda) return r(400, { error: "scheda_non_valida", messaggio: "Dati della scheda mancanti o non validi (titolo, materia, visibilità)." });
  if (file.size > MAX_FILE_BYTES) return r(413, { error: "troppo_grande", messaggio: "Il file supera il limite di 5 MB." });

  // il MIME dichiarato dal browser e l'estensione non contano: decide il contenuto
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length !== file.size) return r(400, { error: "upload_incompleto", messaggio: "Upload non completato." });
  const v = verificaBytes(file.name, bytes);
  if (v.ok === false) { await d.registraFallito(u.id, "verifica", v.motivo); return r(422, { error: "formato_non_valido", messaggio: v.motivo }); }

  const prima = await d.spazio(u.id);
  if (prima.usato_utente + bytes.length > QUOTA_UTENTE) return r(507, { error: "quota_utente", messaggio: "Spazio personale esaurito (15 MB). Elimina qualche materiale vecchio." });
  if (prima.usato_totale + bytes.length > TETTO_TOTALE) return r(507, { error: "quota_globale", messaggio: "Archivio della scuola pieno: al momento non è possibile caricare altri file." });

  const percorso = `${u.id}/${d.adesso()}_${d.casuale()}_${nomeSicuro(file.name)}`;
  const esito = await d.carica(percorso, bytes, v.mime);
  if (!esito.ok) {
    await d.registraFallito(u.id, "storage", `${esito.stato} ${esito.messaggio ?? ""}`);
    // il trigger del database segnala le quote con 53100: arriva come errore dello Storage
    return /esaurito|pieno|53100/i.test(esito.messaggio ?? "") ? r(507, { error: "quota", messaggio: "Spazio esaurito: il file non è stato salvato." }) : r(502, { error: "storage", messaggio: "Caricamento non riuscito. Riprova." });
  }
  // da qui in poi il file esiste: ogni uscita senza scheda lo rimuove (se non ci riesce resta per la pulizia orfani)
  const annulla = async (fase: string, motivo: string) => {
    const tolto = await d.rimuovi(percorso).catch(() => false);
    await d.registraFallito(u.id, fase, tolto ? motivo : `${motivo} (file rimasto: lo rimuove la pulizia)`).catch(() => undefined);
  };

  // controllo di sicurezza DOPO l'upload, sui dati reali dello Storage: se due upload simultanei hanno sfondato la quota
  // il file appena caricato viene tolto (mai un superamento permanente)
  let dopo: { usato_utente: number; usato_totale: number };
  try { dopo = await d.spazio(u.id); }
  catch { await annulla("quota", "verifica dello spazio non riuscita"); return r(502, { error: "database", messaggio: "Caricamento non riuscito. Riprova." }); }
  if (dopo.usato_utente > QUOTA_UTENTE || dopo.usato_totale > TETTO_TOTALE) {
    await annulla("quota", "superamento rilevato dopo l'upload");
    return r(507, { error: "quota", messaggio: "Spazio esaurito: il file non è stato salvato." });
  }

  const dati = { percorso, mime: v.mime, dimensione: bytes.length, file_nome: file.name.slice(0, 255) };
  let creata: { id?: string; messaggio?: string; incerto?: boolean };
  try { creata = await d.crea(token, { ...scheda, owner_id: u.id, file_path: percorso, file_nome: dati.file_nome, mime: v.mime, dimensione: bytes.length }); }
  catch { creata = { incerto: true }; }
  if (creata.id) return r(200, { id: creata.id, ...dati });
  if (creata.incerto) {
    // risposta persa: prima di cancellare si chiede al database; se non risponde il file resta (mai una scheda senza file)
    const esiste = await d.haRecord(percorso).catch(() => null);
    if (esiste === true) return r(200, { id: null, ...dati });
    if (esiste === null) return r(502, { error: "esito_incerto", messaggio: "Esito non confermato: controlla la biblioteca prima di ricaricare." });
  }
  await annulla("scheda", creata.messaggio ?? "scheda non creata");
  return r(422, { error: "scheda_rifiutata", messaggio: creata.messaggio ?? "La scheda non è stata salvata: il file non è stato conservato. Riprova." });
}

async function eliminazione(req: Request, d: Deps, token: string): Promise<Risposta> {
  const b = await req.json().catch(() => null) as { azione?: unknown; id?: unknown } | null;
  if (!b || b.azione !== "elimina" || typeof b.id !== "string" || !UUID.test(b.id)) return r(400, { error: "richiesta_non_valida", messaggio: "Richiesta non valida." });
  // i percorsi si leggono PRIMA: dopo l'eliminazione le righe delle versioni non esistono piu'
  const percorsi = await d.percorsi(token, b.id);
  if (!percorsi) return r(404, { error: "non_trovato", messaggio: "Materiale non trovato." });
  if (!(await d.elimina(token, b.id))) return r(403, { error: "non_autorizzato", messaggio: "Non puoi eliminare questo materiale." });
  let rimasti = 0;
  for (const p of percorsi) if (!(await d.rimuovi(p).catch(() => false))) rimasti++;
  return r(200, { eliminato: true, file_rimossi: percorsi.length - rimasti, file_rimasti: rimasti });
}
