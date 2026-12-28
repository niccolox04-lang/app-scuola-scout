// Prova REALE di CAV Materials su cav-study, con il tuo account. La password si digita qui nel terminale: non viene salvata né stampata.
// Carica due piccoli file di prova, li scarica, controlla i rifiuti e alla fine li elimina.
//   node scripts/prova-reale.mjs            prova completa
//   node scripts/prova-reale.mjs dopo027    in piu' verifica che l'upload diretto sia chiuso
// L'esito (senza email, password o token) viene salvato in prova-reale-esito.txt.
import { createClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";

const env = Object.fromEntries(readFileSync(new URL("../.env.production", import.meta.url), "utf8").split(/\r?\n/).filter((r) => r.includes("=")).map((r) => [r.slice(0, r.indexOf("=")).trim(), r.slice(r.indexOf("=") + 1).trim().replace(/^"|"$/g, "")]));
const URL_ = env.VITE_SUPABASE_URL, ANON = env.VITE_SUPABASE_ANON_KEY;

const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
const scritte = rl[Symbol.asyncIterator](); // un solo lettore per entrambe le domande
async function chiedi(domanda, nascosta = false) {
  rl.setPrompt(domanda);
  rl.prompt();
  const originale = rl._writeToOutput;
  if (nascosta) rl._writeToOutput = () => {};
  const { value = "" } = await scritte.next();
  if (nascosta) { rl._writeToOutput = originale; process.stdout.write("\n"); }
  return value.trim();
}

let passati = 0, falliti = 0;
const righe = [`Prova del ${new Date().toISOString()}${process.argv[2] ? ` (${process.argv[2]})` : ""}`];
const scrivi = (r) => { righe.push(r); console.log(r); writeFileSync(new URL("../prova-reale-esito.txt", import.meta.url), righe.join("\n") + "\n"); };
const prova = (nome, cond, extra = "") => { cond ? passati++ : falliti++; scrivi((cond ? "OK   " : "NO   ") + nome + (extra ? ` — ${extra}` : "")); };
const marca = `prova automatica ${Date.now()}`; // identifica le schede create da questa esecuzione

const email = await chiedi("Email @lcavour.it: ");
const password = await chiedi("Password (non viene mostrata): ", true);
rl.close();
const sb = createClient(URL_, ANON, { auth: { persistSession: false } });
const accesso = await sb.auth.signInWithPassword({ email, password });
if (accesso.error) { scrivi(`NO   accesso — ${accesso.error.message}`); await new Promise((r) => setTimeout(r, 300)); process.exit(1); }
const uid = accesso.data.user.id;
const token = accesso.data.session.access_token;

async function funzione(corpo) {
  const headers = { Authorization: `Bearer ${token}`, apikey: ANON };
  if (typeof corpo === "string") headers["Content-Type"] = "application/json";
  const r = await fetch(`${URL_}/functions/v1/materiali-carica`, { method: "POST", headers, body: corpo });
  return { stato: r.status, ...(await r.json().catch(() => ({}))) };
}
const modulo = (nome, contenuto, titolo) => {
  const fd = new FormData();
  fd.append("file", new File([contenuto], nome));
  fd.append("scheda", JSON.stringify({ titolo, materia: "Altro", descrizione: marca, tag: ["prova"], visibilita: "istituto" }));
  return fd;
};
const spazio = async () => (await sb.rpc("materiali_spazio")).data;

const creati = [];
try {
  const prima = await spazio();
  const testo = `Prova CAV Materials ${new Date().toISOString()}\n`.repeat(20);
  const a = await funzione(modulo("prova-cav.txt", testo, "PROVA automatica (da eliminare)"));
  prova("caricamento tramite funzione", a.stato === 200 && !!a.id, `${a.stato} ${a.messaggio ?? ""}`);
  if (a.id) {
    creati.push(a.id);
    const riga = (await sb.from("materiali_materiali").select("file_path,dimensione,mime").eq("id", a.id).maybeSingle()).data;
    prova("scheda creata con dimensione e tipo reali", riga?.dimensione === Buffer.byteLength(testo) && riga?.mime === "text/plain", JSON.stringify(riga && { dimensione: riga.dimensione, mime: riga.mime }));
    const url = (await sb.storage.from("materiali").createSignedUrl(a.percorso, 60, { download: "prova-cav.txt" })).data?.signedUrl;
    prova("download identico all'originale", !!url && (await (await fetch(url)).text()) === testo);
    const dopo = await spazio();
    prova("spazio personale conteggiato (metadata.size)", dopo.usato_utente === prima.usato_utente + Buffer.byteLength(testo), `${prima.usato_utente} -> ${dopo.usato_utente}`);
    const v = await sb.rpc("materiali_nuova_versione", { p_id: a.id, p_file_path: a.percorso, p_file_nome: "x", p_mime: "text/plain", p_dimensione: 1 });
    prova("versioning ancora disabilitato", !!v.error, v.error?.code ?? "");
  }
  const falso = await funzione(modulo("finto.pdf", "questo non è un PDF", "PROVA rifiuto formato"));
  prova("file camuffato rifiutato", falso.stato === 422, `${falso.stato} ${falso.messaggio ?? ""}`);
  const grande = await funzione(modulo("grande.txt", "a".repeat(5 * 1024 * 1024 + 10), "PROVA rifiuto dimensione"));
  prova("file oltre 5 MB rifiutato", grande.stato === 413, String(grande.stato));
  const prima5 = await spazio();
  const quasi = await funzione(modulo("cinque.txt", "a".repeat(5 * 1024 * 1024), "PROVA 5 MB (da eliminare)"));
  prova("file di 5 MB esatti accettato", quasi.stato === 200 || (prima5.usato_utente + 5 * 1024 * 1024 > prima5.quota_utente && quasi.stato === 507), `${quasi.stato} ${quasi.messaggio ?? ""}`);
  if (quasi.id) creati.push(quasi.id);
  if (process.argv[2] === "dopo027") {
    const d = await sb.storage.from("materiali").upload(`${uid}/diretto-${Date.now()}.txt`, new Blob(["x"], { type: "text/plain" }));
    prova("upload diretto chiuso", !!d.error, d.error?.message ?? "ATTENZIONE: accettato");
  }
} catch (e) {
  prova("esecuzione senza errori imprevisti", false, e.message);
} finally {
  // anche se una risposta si e' persa: le schede di questa esecuzione si ritrovano nel database
  const rimaste = (await sb.from("materiali_materiali").select("id").eq("owner_id", uid).eq("descrizione", marca)).data ?? [];
  for (const id of new Set([...creati, ...rimaste.map((r) => r.id)])) {
    const riga = (await sb.from("materiali_materiali").select("file_path").eq("id", id).maybeSingle()).data;
    const e = await funzione(JSON.stringify({ azione: "elimina", id }));
    prova("eliminazione di scheda e file", e.stato === 200 && e.file_rimasti === 0, `${e.stato} ${e.messaggio ?? ""}`);
    const resta = riga ? (await sb.storage.from("materiali").createSignedUrl(riga.file_path, 60)).data : null;
    prova("file non più scaricabile", !resta);
  }
  const residue = (await sb.from("materiali_materiali").select("id").eq("owner_id", uid).eq("descrizione", marca)).data;
  prova("nessuna scheda di prova rimasta", residue?.length === 0);
  await sb.auth.signOut({ scope: "local" });
}
scrivi(`\n${passati} superate, ${falliti} fallite.`);
process.exitCode = falliti ? 1 : 0; // niente exit forzata: su Windows chiude le connessioni a meta'
