// TEST GATE 1 — quote e `metadata.size` su cav-study con UN account sintetico. NON ESEGUITO. Si lancia solo dopo autorizzazione esplicita.
//
// PREREQUISITI (verificati dallo script prima di scrivere qualsiasi cosa): migrazione 026 applicata e funzione `materiali-carica` pubblicata.
// Motivo: con la policy attuale `materiali_file_leggi` un file senza record non e' visibile al proprietario e, per le regole di PostgreSQL,
// nemmeno cancellabile con il suo token. Prima della 026 un record non si puo' piu' eliminare (difetto (a)). Senza 026 la pulizia con il solo
// token dell'account non e' possibile, quindi il test non parte.
//
// Cosa scrive in remoto: login dell'account sintetico; fino a 7 upload da 3 MB tramite `materiali-carica`; per ogni upload riuscito un record
// nascosto in `materiali_materiali` (serve a rendere il file visibile/cancellabile dal suo proprietario). Nient'altro. Nessuna service role, nessun SQL.
// Pulizia: SOLO con il token dell'account di prova: per ogni record rimuove il file (API Storage) e poi il record; poi signOut.
//
// Uso (PowerShell, dalla cartella app-materials; le credenziali restano nel tuo terminale):
//   $env:CONFERMA="gate1-cav-study"; $env:SINT_EMAIL="sintetico-...@lcavour.it"; $env:SINT_PASSWORD="<digitata da te>"; node scripts/staging/test-metadata-size.mjs
//   Recupero dopo un'interruzione brusca (finestra chiusa, rete caduta): stesse variabili + $env:MODO="pulisci"
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

// uscita con un breve respiro: su Windows process.exit() subito dopo una fetch puo' far crollare libuv (codice 127)
const fine = async (codice) => { process.exitCode = codice; await new Promise((r) => setTimeout(r, 300)); process.exit(codice); };
const qui = (p) => fileURLToPath(new URL(p, import.meta.url));
const env = Object.fromEntries(readFileSync(qui("../../.env.production"), "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]));
// L'URL e' quello di cav-study (pubblico). Solo per provare lo script contro un finto server locale e' ammesso un URL http://127.0.0.1:<porta>.
const LOCALE = process.env.GATE1_URL_LOCALE ?? "";
if (LOCALE && !/^http:\/\/127\.0\.0\.1:\d+$/.test(LOCALE)) { console.error("GATE1_URL_LOCALE ammesso solo come http://127.0.0.1:<porta>."); await fine(2); }
const URL_ = LOCALE || env.VITE_SUPABASE_URL, ANON = env.VITE_SUPABASE_ANON_KEY; // chiavi PUBBLICHE
const EMAIL = process.env.SINT_EMAIL ?? "", PWD = process.env.SINT_PASSWORD ?? "", MODO = process.env.MODO ?? "test";
if (process.env.CONFERMA !== "gate1-cav-study") { console.error("Manca CONFERMA=gate1-cav-study (test non autorizzato)."); await fine(2); }
if (!/^sintetico-[a-z0-9-]+@lcavour\.it$/.test(EMAIL) || !PWD) { console.error("Servono SINT_EMAIL (sintetico-...@lcavour.it) e SINT_PASSWORD nell'ambiente."); await fine(2); }
if (!["test", "pulisci"].includes(MODO)) { console.error("MODO deve essere test o pulisci."); await fine(2); }
if (!URL_ || !ANON) { console.error("URL o chiave pubblica non trovati in .env.production."); await fine(2); }

const MB = 1024 * 1024, TAGLIA = 3 * MB, N = 7, QUOTA = 15 * MB, TITOLO = "[TEST SINTETICO GATE1] ";
const conTimeout = (p, ms, cosa) => { let t; return Promise.race([p, new Promise((_, rj) => { t = setTimeout(() => rj(new Error(`timeout ${cosa} (${ms / 1000} s)`)), ms); })]).finally(() => clearTimeout(t)); };
const c = createClient(URL_, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
const bucket = c.storage.from("materiali");
let uid = null, token = null, inPulizia = false, pulito = false, esito = "non concluso", avvisi = [], anomalie = [], byteOk = true, scritto = false, residui = false, interrotto = false, inVolo = null;

// ---------------- pulizia: usa SOLO il token dell'account di prova (RLS: vede e cancella solo il proprio)
async function pulisci(motivo) {
  if (inPulizia || !uid) return; inPulizia = true;
  console.log(`\n[pulizia] ${motivo}`);
  try {
    // i file senza record sono invisibili al proprietario (policy materiali_file_leggi): per questo ogni upload riuscito ha subito un record
    const { data: recs0 } = await conTimeout(c.from("materiali_materiali").select("id,file_path").eq("owner_id", uid), 30000, "elenco record");
    // per ogni record: prima il file (API Storage), poi il record
    for (const r of recs0 ?? []) {
      const rm = await conTimeout(bucket.remove([r.file_path]), 30000, "remove file");
      const tolti = rm.data?.length ?? 0;
      console.log(`  file ${r.file_path.split("/").pop()}: ${rm.error ? "ERRORE " + rm.error.message : tolti === 1 ? "rimosso" : "NON rimosso (0 righe)"}`);
      if (rm.error || tolti !== 1) { avvisi.push(`file non rimosso: ${r.file_path}`); continue; } // se il file resta, il record resta: il file non diventa invisibile
      const dl = await conTimeout(c.from("materiali_materiali").delete().eq("id", r.id).select("id"), 30000, "delete record");
      if (dl.error || (dl.data?.length ?? 0) !== 1) avvisi.push(`record non eliminato: ${r.id} ${dl.error?.message ?? ""}`);
    }
    const restiRec = (await c.from("materiali_materiali").select("id").eq("owner_id", uid)).data?.length ?? "?";
    const restiFile = ((await bucket.list(uid, { limit: 100 })).data ?? []).filter((o) => o.id).length;
    console.log(`[pulizia] record rimasti: ${restiRec}, file visibili rimasti: ${restiFile} (devono essere 0)`);
    pulito = restiRec === 0 && restiFile === 0 && avvisi.length === 0;
    await c.auth.signOut().catch(() => undefined);
  } catch (e) { avvisi.push("pulizia interrotta: " + e.message); console.error("[pulizia] ERRORE:", e.message); }
}
const esci = async (codice, motivo) => { interrotto = true; if (inVolo) await Promise.race([inVolo.catch(() => undefined), new Promise((r) => setTimeout(r, 100000))]); await pulisci(motivo); finale(); await fine(codice); };
for (const s of ["SIGINT", "SIGTERM", "SIGHUP", "SIGBREAK"]) process.on(s, () => esci(130, `interruzione (${s})`));
process.on("uncaughtException", (e) => { console.error("Errore non gestito:", e.message); esci(1, "errore non gestito"); });
process.on("unhandledRejection", (e) => { console.error("Promessa respinta:", e?.message ?? e); esci(1, "promessa respinta"); });

function finale() {
  console.log(`
ESITO: ${esito}`); if (anomalie.length) console.log("ANOMALIE: " + anomalie.join("; "));
  if (residui) { console.log("ATTENZIONE: l'account ha residui di un test precedente. Lancia MODO=pulisci e NON eliminare l'account finche' non vedi \"PULIZIA: completa\"."); return; }
  if (!scritto) { console.log("PULIZIA: nessuna scrittura effettuata dallo script (solo login): puoi eliminare l'account sintetico dal dashboard."); return; }
  console.log(pulito ? "PULIZIA: completa. Ora elimina l'account sintetico dal dashboard (Authentication > Users > Delete user), poi dillo a Claude per la verifica finale."
    : `PULIZIA: NON COMPLETA${avvisi.length ? " (" + avvisi.join("; ") + ")" : ""}.
  Recupero: rilancia con MODO=pulisci. NON eliminare l'account finche' non vedi "PULIZIA: completa".
  File senza record non sono cancellabili con il token: in quel caso dillo a Claude (verifica in sola lettura) e li rimuovi dal dashboard (Storage > materiali > cartella dell'account) o li lasci alla pulizia orfani dopo 7 giorni.`);
}

// ---------------- accesso
const { data: s, error: e0 } = await conTimeout(c.auth.signInWithPassword({ email: EMAIL, password: PWD }), 30000, "login");
if (e0) { console.error("Login non riuscito:", e0.message); await fine(2); }
uid = s.user.id; token = s.session.access_token;
if (s.user.email?.toLowerCase() !== EMAIL.toLowerCase()) { console.error("Account inatteso: stop."); await c.auth.signOut().catch(() => undefined); await fine(2); }
console.log(`Accesso come account sintetico (${uid.slice(0, 8)}…), modo: ${MODO}`);

if (MODO === "pulisci") { scritto = true; await pulisci("modo pulisci"); finale(); await fine(pulito ? 0 : 1); }

// ---------------- controlli preliminari (nessuna scrittura)
const FN = `${URL_}/functions/v1/materiali-carica`;
try {
  const pre = await conTimeout(fetch(FN, { method: "OPTIONS" }), 20000, "OPTIONS funzione");
  if (pre.status !== 204) throw new Error(`materiali-carica non raggiungibile (HTTP ${pre.status}): funzione non pubblicata?`);
  // sola prova di PRESENZA della 026: il versioning e' sospeso, quindi la risposta attesa e' "permission denied" (non serve eseguirla)
  const rpc = await conTimeout(c.rpc("materiali_nuova_versione", { p_id: "00000000-0000-0000-0000-000000000000", p_file_path: `${uid}/x`, p_file_nome: "x", p_mime: "x", p_dimensione: 0 }), 20000, "rpc 026");
  if (!rpc.error || /Could not find|does not exist|schema cache/i.test(rpc.error.message)) throw new Error("migrazione 026 non applicata (funzione materiali_nuova_versione assente): il test non puo' essere pulito con il solo token. Stop.");
  const dopo = await c.from("materiali_materiali").select("id").eq("owner_id", uid);
  if ((dopo.data?.length ?? 0) > 0) throw new Error("l'account di prova ha gia' dei record: lancia prima MODO=pulisci");
  const { data: lst } = await bucket.list(uid, { limit: 10 }); if ((lst ?? []).filter((o) => o.id).length > 0) throw new Error("cartella dell'account gia' popolata: lancia prima MODO=pulisci");
} catch (e) { residui = /MODO=pulisci/.test(e.message); console.error("PRECONDIZIONE NON SODDISFATTA:", e.message); esito = "non eseguito (precondizione)"; await c.auth.signOut().catch(() => undefined); finale(); await fine(2); }

// ---------------- test: upload sequenziali tramite la funzione (mai in parallelo), un record per ogni file riuscito
const byte = new Uint8Array(TAGLIA).fill(65); // testo 'A' x 3 MB
const sha = createHash("sha256").update(byte).digest("hex");
const prove = [];
// un upload alla volta; se arriva un'interruzione si attende che quello in corso finisca (e abbia il suo record) prima di pulire
async function passo(i) {
  scritto = true;
  const fd = new FormData(); fd.append("file", new File([byte], `metadata-size-test-${i}.txt`, { type: "text/plain" }));
  let r = { i, stato: null, codice: null, percorso: null, nota: "" };
  try {
    const res = await fetch(FN, { method: "POST", headers: { apikey: ANON, Authorization: `Bearer ${token}` }, body: fd, signal: AbortSignal.timeout(90000) });
    const j = await res.json().catch(() => ({})); r.stato = res.status; r.codice = j.error ?? null; r.percorso = j.percorso ?? null; r.nota = (j.messaggio ?? "").slice(0, 90);
    if (res.ok && j.dimensione !== TAGLIA) anomalie.push(`risposta funzione: dimensione ${j.dimensione} != ${TAGLIA}`);
  } catch (e) { r.stato = "errore"; r.nota = e.message; avvisi.push(`upload ${i}: risposta persa/timeout: il file potrebbe esistere senza record (invisibile al token)`); }
  prove.push(r); console.log(`upload ${i} (3 MB): ${r.stato}${r.codice ? " " + r.codice : ""}${r.nota ? " — " + r.nota : ""}`);
  if (r.stato === 200 && r.percorso) {
    const ins = await c.from("materiali_materiali").insert({ owner_id: uid, titolo: TITOLO + i, visibilita: "istituto", nascosto: true, file_path: r.percorso, file_nome: `metadata-size-test-${i}.txt`, dimensione: 0, mime: "text/html" }).select("id,dimensione,mime,nascosto").single();
    if (ins.error) { avvisi.push(`record ${i} non creato (file ${r.percorso} senza record, invisibile al token): ${ins.error.message}`); r.nota += " [record non creato]"; }
    else {
      r.dbDim = Number(ins.data.dimensione); r.dbMime = ins.data.mime; if (!ins.data.nascosto) anomalie.push(`record ${i} NON nascosto (visibile ad altri utenti per pochi minuti)`);
    }
    if (ins.error) return "stop"; // senza record il file e' invisibile: non si prosegue
  } else if (r.stato !== 200) return "stop"; // primo rifiuto o errore: si smette di caricare
  return "avanti";
}
for (let i = 1; i <= N && !interrotto; i++) { inVolo = passo(i); if ((await inVolo) === "stop") break; }
if (interrotto) await new Promise(() => {}); // interruzione in corso: la gestisce esci() (pulizia + uscita)

// ---------------- verifiche sulle dimensioni reali
const riusciti = prove.filter((p) => p.stato === 200), rifiutato = prove.find((p) => p.stato !== 200);
const elenco = ((await bucket.list(uid, { limit: 100 })).data ?? []).filter((o) => o.id);
const dimStorage = elenco.map((o) => Number(o.metadata?.size));
let tuttiOk = riusciti.length > 0 && riusciti.every((p) => p.dbDim === TAGLIA) && elenco.length === riusciti.length && dimStorage.every((d) => d === TAGLIA);
console.log(`metadata.size (Storage) = [${dimStorage.map((d) => d / MB + " MB").join(", ")}]; dimensione letta dal trigger nei record = [${riusciti.map((p) => (p.dbDim ?? "?") / MB + " MB").join(", ")}]`);
if (riusciti[0]?.percorso) {
  const dl = await bucket.download(riusciti[0].percorso);
  if (dl.error) { byteOk = false; anomalie.push("download di controllo non riuscito: " + dl.error.message); }
  else { const b = new Uint8Array(await dl.data.arrayBuffer()); const okByte = b.length === TAGLIA && createHash("sha256").update(b).digest("hex") === sha; console.log(`byte scaricati = ${b.length}, hash ${okByte ? "IDENTICO" : "DIVERSO"} a quello caricato`); if (!okByte) { byteOk = false; anomalie.push("i byte nello Storage non coincidono con quelli inviati"); } }
}
tuttiOk = tuttiOk && byteOk;
const totale = dimStorage.reduce((a, b) => a + (b || 0), 0);
if (!tuttiOk) anomalie.push("metadata.size / dimensione nei record NON coincide con i 3 MB inviati");
const motivo = rifiutato ? `${rifiutato.stato}${rifiutato.codice ? " " + rifiutato.codice : ""}` : "";
if (!tuttiOk) esito = "C — DIMENSIONI/BYTE NON COERENTI: quote inaffidabili. FERMARSI e non procedere con 027/rilascio";
else if (rifiutato?.i === 6 && rifiutato.stato === 507) esito = `A — rifiuto al 6° file (${motivo}): le quote funzionano con la dimensione reale; totale nello Storage ${totale / MB} MB (≤ 15 MB)`;
else if (rifiutato?.i === 7 && rifiutato.stato === 507) esito = `B — 6° file ACCETTATO (totale ${totale / MB} MB > 15 MB) e rifiuto solo al 7° (${motivo}): le quote lavorano con un file di ritardo. Sforamento massimo di un file; da valutare prima del rilascio`;
else if (!rifiutato && riusciti.length === N) esito = `C — SUPERAMENTO ANOMALO: 7 file da 3 MB (${totale / MB} MB) accettati, nessun rifiuto: quote INEFFICACI. FERMARSI`;
else esito = `INCERTO — esito non previsto (primo non-200 al file ${rifiutato?.i}: ${motivo}, ${rifiutato?.nota ?? ""}): non interpretabile, rivedere con Claude`;
await pulisci("fine test");
finale();
await fine(pulito && /^[AB] /.test(esito) ? 0 : 1);
