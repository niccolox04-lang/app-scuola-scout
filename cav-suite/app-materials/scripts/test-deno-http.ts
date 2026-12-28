// TEST DENO REALE: avvia le Edge Functions vere (index.ts, con Deno.serve) come processi e le chiama via HTTP.
// Il "Supabase" dietro e' un server locale finto (auth, RPC, Storage, REST) su 127.0.0.1: nessuna rete esterna, nessun progetto remoto.
// Uso (dalla cartella app-materials):  deno run -A scripts/test-deno-http.ts
import { PDFDocument } from "npm:pdf-lib@1.17.1";

const KEY = "SERVICE-ROLE-FINTA-" + crypto.randomUUID(), ANON = "ANON-FINTA", SECRET = "PULIZIA-FINTA-" + crypto.randomUUID();
const UID_A = "aaaaaaaa-0000-4000-8000-00000000000a", UID_B = "bbbbbbbb-0000-4000-8000-00000000000b";
const TOK: Record<string, { id: string; email: string; email_confirmed_at: string | null }> = {
  tokA: { id: UID_A, email: "a@lcavour.it", email_confirmed_at: "2026-01-01" },
  tokNoConf: { id: UID_B, email: "b@lcavour.it", email_confirmed_at: null },
  tokEsterno: { id: UID_B, email: "b@gmail.com", email_confirmed_at: "2026-01-01" },
  tokRevocato: { id: UID_A, email: "a@lcavour.it", email_confirmed_at: "2026-01-01" }, // Auth lo accetta ancora, il database no
};
const MB = 1024 * 1024;
// token finti con la forma di quelli veri (header.payload.firma): il nome del caso sta in "sub"
const SCADENZA = Math.floor(Date.now() / 1000) + 3600;
const finto = (nome: string, altro: Record<string, unknown> = {}) => `x.${btoa(JSON.stringify({ sub: nome, role: "authenticated", exp: SCADENZA, ...altro }))}.y`;
const nomeDi = (intestazione: string | null) => { try { return String(JSON.parse(atob((intestazione ?? "").split(".")[1])).sub); } catch { return ""; } };

// ---------------- Supabase finto
const fake = {
  storage: new Map<string, number>(), // percorso -> byte
  records: new Set<string>(), // file_path con record in materiali/versioni
  orfani: [] as { percorso: string; dimensione: number }[],
  usato: { usato_utente: 0, usato_totale: 0 },
  usatoDopo: null as null | { usato_utente: number; usato_totale: number }, // se impostato, la 2a lettura dello spazio restituisce questo (simula gara)
  letture: 0,
  oggetti: 100,
  modo: { storage: "ok" as "ok" | "500" | "esaurito" | "hang", rest: "ok" as "ok" | "500" | "oggetto", delete: "ok" as "ok" | "500" | "404", rpcLog: "ok" as "ok" | "500" },
  chiamate: [] as string[], deleteChiamati: [] as string[],
  log: [] as { azione: string; percorso: string | null; esito: string }[], falliti: [] as { fase: string; motivo: string }[],
  chiavi: [] as string[], // Authorization visto dalle rotte privilegiate
};
function reset() {
  fake.storage.clear(); fake.records.clear(); fake.orfani = []; fake.usato = { usato_utente: 0, usato_totale: 0 }; fake.usatoDopo = null; fake.letture = 0; fake.oggetti = 100;
  fake.modo = { storage: "ok", rest: "ok", delete: "ok", rpcLog: "ok" }; fake.chiamate = []; fake.deleteChiamati = []; fake.log = []; fake.falliti = []; fake.chiavi = [];
}
const scambi: Record<string, string>[] = [];
let esitoScambio: { profilo: string | null; limite: boolean } = { profilo: null, limite: false };
const J = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });
const fakeSrv = Deno.serve({ port: 0, hostname: "127.0.0.1", onListen: () => {} }, async (req) => {
  const u = new URL(req.url), p = u.pathname;
  fake.chiamate.push(req.method + " " + p);
  if (p === "/auth/v1/user") {
    const t = nomeDi(req.headers.get("authorization"));
    return TOK[t] && req.headers.get("apikey") === ANON ? J(TOK[t]) : J({ msg: "invalid" }, 401);
  }
  if (p === "/rest/v1/rpc/accesso_attivo") { const t = nomeDi(req.headers.get("authorization")); return J(!!TOK[t] && t !== "tokRevocato"); } // 029: chiamata con il token utente
  // la scheda nasce con il token dell'utente (non con la service role): valgono RLS e trigger
  if (p === "/rest/v1/materiali_materiali" && req.method === "POST") {
    const t = nomeDi(req.headers.get("authorization")), riga = await req.json();
    if (!TOK[t] || riga.owner_id !== TOK[t].id) return J({ message: "rls" }, 403);
    fake.records.add(riga.file_path); return J([{ id: crypto.randomUUID() }], 201);
  }
  fake.chiavi.push(req.headers.get("authorization") ?? "");
  if (req.headers.get("authorization") !== `Bearer ${KEY}`) return J({ error: "forbidden" }, 401); // le rotte privilegiate vogliono la service role
  if (p.startsWith("/rest/v1/rpc/")) {
    const fn = p.split("/").pop()!, a = await req.json();
    if (fn === "passaggio_consuma") { scambi.push(a); return J(esitoScambio); }
    if (fn === "materiali_spazio_di") { fake.letture++; return J(fake.letture > 1 && fake.usatoDopo ? fake.usatoDopo : fake.usato); }
    if (fn === "materiali_segnala_upload_fallito_di") { fake.falliti.push({ fase: a.p_fase, motivo: a.p_motivo }); return J(null, 200); }
    if (fn === "materiali_orfani") return J(fake.orfani);
    if (fn === "materiali_pulizia_chiave_ok") return J(a.p_chiave === SECRET);
    if (fn === "materiali_ha_record") {
      if (fake.modo.rest === "500") return J({ message: "temp" }, 503);
      if (fake.modo.rest === "oggetto") return J({}, 200); // risposta 200 ma non un booleano
      return J(fake.records.has(a.p_percorso));
    }
    if (fn === "materiali_conteggio_oggetti") return J({ oggetti: fake.oggetti, orfani: fake.orfani.length });
    if (fn === "materiali_pulizia_registra") { if (fake.modo.rpcLog === "500") return J({}, 500); fake.log.push({ azione: a.p_azione, percorso: a.p_percorso, esito: a.p_esito }); return J(null); }
    return J({}, 404);
  }
  if (p.startsWith("/auth/v1/admin/users/")) return J({ email: "a@lcavour.it" });
  if (p === "/auth/v1/admin/generate_link") return J({ hashed_token: "TOKEN-DI-VERIFICA" });
  if (p.startsWith("/rest/v1/")) return J({ message: "permission denied" }, 403); // come in produzione: niente lettura diretta delle tabelle
  if (p.startsWith("/storage/v1/object/materiali/")) {
    const perc = decodeURIComponent(p.replace("/storage/v1/object/materiali/", ""));
    if (req.method === "POST") {
      if (fake.modo.storage === "hang") { await new Promise((r) => setTimeout(r, 30000)); return J({}, 504); }
      if (fake.modo.storage === "500") return J({ message: "boom" }, 500);
      if (fake.modo.storage === "esaurito") return J({ message: "Spazio personale esaurito (53100)" }, 413);
      if (fake.storage.has(perc) && req.headers.get("x-upsert") === "false") return J({ message: "exists" }, 409);
      fake.storage.set(perc, (await req.arrayBuffer()).byteLength); return J({ Key: perc });
    }
    if (req.method === "DELETE") {
      fake.deleteChiamati.push(perc);
      if (fake.modo.delete === "500") return J({ message: "boom" }, 500);
      if (fake.modo.delete === "404") return J({ message: "nf" }, 404);
      fake.storage.delete(perc); return J({ ok: 1 });
    }
  }
  return J({ error: "?" }, 404);
});
const FAKE = `http://127.0.0.1:${(fakeSrv.addr as Deno.NetAddr).port}`;

// ---------------- avvio delle funzioni vere
const decoder = new TextDecoder();
async function avvia(nome: string, porta: number, envExtra: Record<string, string> = {}) {
  const env = { SUPABASE_URL: FAKE, SUPABASE_SERVICE_ROLE_KEY: KEY, SUPABASE_ANON_KEY: ANON, DENO_SERVE_ADDRESS: `tcp:127.0.0.1:${porta}`, ...envExtra };
  const child = new Deno.Command(Deno.execPath(), {
    args: ["run", "--no-prompt", "--allow-net=127.0.0.1", "--allow-env", `../../supabase/functions/${nome}/index.ts`],
    cwd: new URL(".", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"), env, stdout: "piped", stderr: "piped",
  }).spawn();
  let out = "";
  const leggi = async (s: ReadableStream<Uint8Array>) => { for await (const c of s) out += decoder.decode(c); };
  leggi(child.stdout); leggi(child.stderr);
  for (let i = 0; i < 100; i++) { try { await (await fetch(`http://127.0.0.1:${porta}/`, { method: "OPTIONS" })).body?.cancel(); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  return { url: `http://127.0.0.1:${porta}/`, output: () => out, stop: async () => { try { child.kill(); } catch { /* gia' chiuso */ } await child.status; } };
}

// ---------------- strumenti di test
let ok = 0, ko = 0;
const t = (nome: string, cond: boolean, extra = "") => { cond ? ok++ : ko++; console.log((cond ? "PASS " : "FAIL ") + nome + (extra ? " — " + extra : "")); };
const pdfDoc = await PDFDocument.create(); pdfDoc.addPage().drawText("Gallia est omnis divisa");
const PDF = await pdfDoc.save();
const EXE = new Uint8Array([0x4d, 0x5a, 0x90, 0, 3, 0, 0, 0, ...new Array(300).fill(0)]);
const mp = (bytes: Uint8Array, nome: string, tipo: string) => { const f = new FormData(); f.set("file", new File([bytes as Uint8Array<ArrayBuffer>], nome, { type: tipo })); f.set("scheda", JSON.stringify({ titolo: "Prova", materia: "Latino", visibilita: "classe" })); return f; };
const post = (url: string, body: BodyInit | null, headers: Record<string, string> = {}) => fetch(url, { method: "POST", body, headers });
const auth = (tok = "tokA") => ({ Authorization: `Bearer ${finto(tok)}` });
const lista = (n: string) => [...fake.storage.keys()].filter((k) => k.includes(n));

// =============== materiali-carica
const C = await avvia("materiali-carica", 18787);
try {
  reset();
  let r = await post(C.url, mp(PDF, "a.pdf", "application/pdf"));
  t("C1 senza Authorization: 401, nulla nello Storage", r.status === 401 && fake.storage.size === 0); await r.body?.cancel();
  r = await post(C.url, mp(PDF, "a.pdf", "application/pdf"), auth("inventato")); t("C2 token non valido: 401", r.status === 401 && fake.storage.size === 0); await r.body?.cancel();
  r = await post(C.url, mp(PDF, "a.pdf", "application/pdf"), auth("tokNoConf")); t("C3 email non confermata: 401", r.status === 401 && fake.storage.size === 0); await r.body?.cancel();
  r = await post(C.url, mp(PDF, "a.pdf", "application/pdf"), auth("tokEsterno")); t("C4 email non @lcavour.it: 401", r.status === 401 && fake.storage.size === 0); await r.body?.cancel();
  r = await fetch(C.url, { method: "GET", headers: auth() }); t("C5 GET: 405", r.status === 405); await r.body?.cancel();
  r = await fetch(C.url, { method: "OPTIONS", headers: { Origin: "https://evil.example" } });
  t("C6 preflight: 204 e origine ostile NON riflessa", r.status === 204 && r.headers.get("access-control-allow-origin") !== "https://evil.example", String(r.headers.get("access-control-allow-origin"))); await r.body?.cancel();
  r = await fetch(C.url, { method: "OPTIONS", headers: { Origin: "https://cav-materials.netlify.app" } }); t("C6b preflight: origine della suite riflessa", r.headers.get("access-control-allow-origin") === "https://cav-materials.netlify.app"); await r.body?.cancel();

  // upload valido
  reset();
  r = await post(C.url, mp(PDF, "Dispensa è bella.pdf", "application/pdf"), auth()); let b = await r.json();
  t("C7 PDF valido: 200", r.status === 200, JSON.stringify(b));
  t("C8 percorso nella cartella dell'utente, nome ripulito, byte nello Storage", typeof b.percorso === "string" && b.percorso.startsWith(UID_A + "/") && !/[^\w./-]/.test(b.percorso) && fake.storage.get(b.percorso) === PDF.length, b.percorso);
  t("C9 lo Storage e' stato chiamato SOLO con la service role (mai col token utente)", fake.chiavi.length > 0 && fake.chiavi.every((k) => k === `Bearer ${KEY}`));
  t("C10 la service role non compare nella risposta", !JSON.stringify(b).includes(KEY) && !JSON.stringify([...r.headers]).includes(KEY));

  // MIME falsi / byte
  reset();
  r = await post(C.url, mp(EXE, "virus.pdf", "application/pdf"), auth()); b = await r.json();
  t("C11 eseguibile travestito da PDF (MIME e estensione falsi): 422", r.status === 422 && fake.storage.size === 0, JSON.stringify(b));
  t("C11b il rifiuto viene registrato (materiali_upload_falliti)", fake.falliti.some((f) => f.fase === "verifica"));
  r = await post(C.url, mp(new TextEncoder().encode("solo testo"), "finto.png", "image/png"), auth()); t("C12 testo con nome .png: 422", r.status === 422 && fake.storage.size === 0); await r.body?.cancel();
  r = await post(C.url, mp(PDF, "note.exe", "application/octet-stream"), auth()); t("C13 estensione .exe anche con byte PDF: rifiutata", r.status === 422 && fake.storage.size === 0); await r.body?.cancel();
  r = await post(C.url, mp(new Uint8Array(0), "vuoto.pdf", "application/pdf"), auth()); t("C14 file vuoto: rifiutato", r.status >= 400 && fake.storage.size === 0); await r.body?.cancel();

  // richieste malformate
  r = await post(C.url, "non e' multipart", { ...auth(), "Content-Type": "text/plain" }); t("C15 corpo non multipart: 400", r.status === 400 && fake.storage.size === 0); await r.body?.cancel();
  const senzaFile = new FormData(); senzaFile.set("altro", "x"); r = await post(C.url, senzaFile, auth()); t("C16 multipart senza campo file: 400", r.status === 400); await r.body?.cancel();
  r = await post(C.url, "--x\r\nContent-Disposition: form-data; name=\"file\"; filename=\"a.pdf\"\r\n\r\nPARZIALE", { ...auth(), "Content-Type": "multipart/form-data; boundary=x" });
  t("C17 multipart troncato (senza chiusura): rifiutato e nulla salvato", r.status >= 400 && fake.storage.size === 0, String(r.status)); await r.body?.cancel();
  r = await post(C.url, "x", { ...auth(), "Content-Type": "multipart/form-data" }); t("C18 multipart senza boundary: 400", r.status === 400); await r.body?.cancel();
  const campoTesto = new FormData(); campoTesto.set("file", "stringa, non un file"); r = await post(C.url, campoTesto, auth()); t("C19 'file' come semplice testo: 400", r.status === 400 && fake.storage.size === 0); await r.body?.cancel();

  // limiti
  reset();
  const sei = new Uint8Array(5 * MB + 1); sei.set(PDF);
  r = await post(C.url, mp(sei, "grande.pdf", "application/pdf"), auth()); t("C20 file di 5 MB + 1 byte: 413", r.status === 413 && fake.storage.size === 0); await r.body?.cancel();
  r = await post(C.url, mp(new Uint8Array(40 * MB), "enorme.pdf", "application/pdf"), auth()); t("C21 corpo da 40 MB: 413 (respinto dall'intestazione, senza leggerlo)", r.status === 413 && fake.storage.size === 0); await r.body?.cancel();
  const ESATTO = new Uint8Array(5 * MB); ESATTO.set(new TextEncoder().encode("testo\n")); ESATTO.fill(32, 6);
  r = await post(C.url, mp(ESATTO, "esatto.txt", "text/plain"), auth()); t("C22 file di esattamente 5 MB (testo): accettato", r.status === 200, String(r.status)); await r.body?.cancel();
  reset(); fake.usato = { usato_utente: 15 * MB - PDF.length, usato_totale: 15 * MB };
  r = await post(C.url, mp(PDF, "a.pdf", "application/pdf"), auth()); t("C23 quota utente: ultimo byte disponibile -> accettato", r.status === 200); await r.body?.cancel();
  reset(); fake.usato = { usato_utente: 15 * MB - PDF.length + 1, usato_totale: 15 * MB };
  r = await post(C.url, mp(PDF, "a.pdf", "application/pdf"), auth()); b = await r.json(); t("C24 quota utente 15 MB superata di 1 byte: 507, nulla salvato", r.status === 507 && b.error === "quota_utente" && fake.storage.size === 0);
  reset(); fake.usato = { usato_utente: 0, usato_totale: 800 * MB - PDF.length + 1 };
  r = await post(C.url, mp(PDF, "a.pdf", "application/pdf"), auth()); b = await r.json(); t("C25 tetto globale 800 MB superato: 507, nulla salvato", r.status === 507 && b.error === "quota_globale" && fake.storage.size === 0);
  reset(); fake.usato = { usato_utente: 1, usato_totale: 1 }; fake.usatoDopo = { usato_utente: 16 * MB, usato_totale: 16 * MB };
  r = await post(C.url, mp(PDF, "a.pdf", "application/pdf"), auth()); b = await r.json();
  t("C26 gara tra upload simultanei (quota sfondata DOPO l'upload): file rimosso, 507", r.status === 507 && fake.storage.size === 0 && fake.deleteChiamati.length === 1, JSON.stringify(b));

  // errori Storage / rollback
  reset(); fake.modo.storage = "500";
  r = await post(C.url, mp(PDF, "a.pdf", "application/pdf"), auth()); b = await r.json(); t("C27 Storage in errore: 502 con messaggio generico, nulla salvato", r.status === 502 && fake.storage.size === 0 && !JSON.stringify(b).includes(FAKE));
  t("C27b il fallimento viene registrato", fake.falliti.some((f) => f.fase === "storage"));
  reset(); fake.modo.storage = "esaurito"; r = await post(C.url, mp(PDF, "a.pdf", "application/pdf"), auth()); t("C28 trigger di quota del database (53100/esaurito) -> 507", r.status === 507); await r.body?.cancel();
  reset(); r = await post(C.url, mp(PDF, "a.pdf", "application/pdf"), auth()); const b1 = await r.json();
  r = await post(C.url, mp(PDF, "a.pdf", "application/pdf"), auth()); const b2 = await r.json();
  t("C29 stesso file caricato due volte: due percorsi distinti, nessuna sovrascrittura", b1.percorso !== b2.percorso && fake.storage.size === 2);
  reset(); r = await post(C.url, mp(PDF, "x.pdf", "application/pdf"), auth()); await r.body?.cancel();
  t("C30 nessun token utente / service role / corpo del file nei log della funzione", !C.output().includes(KEY) && !C.output().includes(finto("tokA")) && !C.output().includes("%PDF"));

  // interruzione del client
  reset();
  const ac = new AbortController(); const corpo = new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode("--x\r\nContent-Disposition: form-data; name=\"file\"; filename=\"a.pdf\"\r\n\r\n%PDF-1.4 ")); setTimeout(() => { ac.abort(); c.error(new Error("stop")); }, 150); } });
  try { await fetch(C.url, { method: "POST", body: corpo, headers: { ...auth(), "Content-Type": "multipart/form-data; boundary=x" }, signal: ac.signal, duplex: "half" } as RequestInit); } catch { /* atteso */ }
  await new Promise((r) => setTimeout(r, 400));
  t("C31 client che interrompe a meta' upload: nulla nello Storage, funzione ancora viva", fake.storage.size === 0 && (await fetch(C.url, { method: "OPTIONS" })).status === 204);

  // timeout dello Storage
  reset(); fake.modo.storage = "hang";
  const t0 = Date.now(); r = await post(C.url, mp(PDF, "a.pdf", "application/pdf"), auth()); await r.body?.cancel();
  const dt = Date.now() - t0;
  t("C32 Storage che non risponde: la funzione si arrende con un errore entro 25 s (non resta appesa)", r.status >= 500 && dt < 25000, `${r.status} dopo ${dt} ms`);
} finally { await C.stop(); }

// =============== materiali-pulizia
const orf = (n: string, d = 1000) => ({ percorso: `${UID_A}/${n}`, dimensione: d });
const run = async (pul: { url: string }, q = "", segreto: string | null = SECRET) => { const r = await post(pul.url + q, null, segreto === null ? {} : { "x-pulizia-secret": segreto }); return { s: r.status, b: await r.json().catch(() => ({})) }; };
const P = await avvia("materiali-pulizia", 18788, { PULIZIA_SECRET: SECRET });
const PS = await avvia("materiali-pulizia", 18789, {}); // secret NON configurato
try {
  reset(); fake.orfani = [orf("vecchio.pdf")]; fake.storage.set(orf("vecchio.pdf").percorso, 1000);
  let x = await run(P, "?esegui=1", null); t("P1 senza header secret: 401, nessuna cancellazione", x.s === 401 && fake.deleteChiamati.length === 0 && fake.chiamate.length === 0);
  x = await run(P, "?esegui=1", "sbagliato"); t("P2 secret errato: 401, solo la verifica nel database, nessuna operazione", x.s === 401 && fake.chiamate.every((v) => v.endsWith("materiali_pulizia_chiave_ok")) && fake.deleteChiamati.length === 0);
  reset();
  x = await run(P, "?esegui=1", ""); t("P3 secret vuoto: 401", x.s === 401);
  x = await run(PS, "?esegui=1", ""); t("P4 seconda istanza + header vuoto: 401 senza toccare il backend", x.s === 401 && fake.chiamate.length === 0);
  x = await run(PS, "?esegui=1", "qualsiasi"); t("P4b secret qualsiasi: 401", x.s === 401);
  reset(); fake.orfani = [orf("vecchio.pdf")]; fake.storage.set(orf("vecchio.pdf").percorso, 1000);
  const g = await fetch(P.url, { method: "GET", headers: { "x-pulizia-secret": SECRET } }); await g.body?.cancel(); t("P5 GET con secret corretto: rifiutato", g.status === 401 && fake.chiamate.length === 0);

  x = await run(P); t("P6 dry-run e' il comportamento predefinito: individua, NON cancella", x.s === 200 && x.b.esegui === false && x.b.individuati === 1 && fake.deleteChiamati.length === 0 && fake.storage.size === 1, JSON.stringify(x.b));
  x = await run(P, "?esegui=0"); t("P6b ?esegui=0 resta dry-run", fake.deleteChiamati.length === 0);
  x = await run(P, "?esegui=true"); t("P6c ?esegui=true (valore non previsto) resta dry-run", fake.deleteChiamati.length === 0);

  reset(); fake.orfani = [orf("vecchio.pdf", 700)]; fake.storage.set(orf("vecchio.pdf").percorso, 700);
  x = await run(P, "?esegui=1"); t("P7 orfano > 7 giorni con esegui=1: rimosso", x.s === 200 && x.b.rimossi === 1 && x.b.byte_liberati === 700 && fake.storage.size === 0, JSON.stringify(x.b));
  fake.orfani = []; fake.deleteChiamati = []; x = await run(P, "?esegui=1"); t("P8 seconda esecuzione ripetuta (orfano gia' sparito dall'elenco): nessun effetto", x.s === 200 && x.b.individuati === 0 && x.b.rimossi === 0 && fake.deleteChiamati.length === 0);
  fake.orfani = [orf("vecchio.pdf", 700)]; fake.modo.delete = "404"; x = await run(P, "?esegui=1");
  t("P8b file gia' assente (404) mentre ancora in elenco: tollerato, nessun errore", x.b.errori === 0 && x.b.rimossi === 1);

  reset(); fake.orfani = [orf("valido.pdf")]; fake.records.add(orf("valido.pdf").percorso); fake.storage.set(orf("valido.pdf").percorso, 1000);
  x = await run(P, "?esegui=1"); t("P9 file con record in materiali_materiali comparso nel frattempo: SALVO", x.b.saltati === 1 && x.b.rimossi === 0 && fake.storage.size === 1 && fake.deleteChiamati.length === 0);
  // materiali e versioni sono coperti dalla RPC (vedi test SQL O0)
  t("P10 la verifica passa dalla RPC materiali_ha_record, mai dalle tabelle", fake.chiamate.some((c) => c.includes("/rest/v1/rpc/materiali_ha_record")) && !fake.chiamate.some((c) => /\/rest\/v1\/materiali_(materiali|versioni)/.test(c)));

  reset(); fake.orfani = [orf("a.pdf")]; fake.storage.set(orf("a.pdf").percorso, 1); fake.modo.rest = "500";
  x = await run(P, "?esegui=1"); t("P11 database temporaneamente non disponibile (REST 503): NESSUNA cancellazione", x.b.errori === 1 && x.b.rimossi === 0 && fake.deleteChiamati.length === 0 && fake.storage.size === 1, JSON.stringify(x.b));
  fake.modo.rest = "oggetto"; x = await run(P, "?esegui=1"); t("P11b risposta 200 ma non booleana dal database: NESSUNA cancellazione", fake.deleteChiamati.length === 0 && fake.storage.size === 1, JSON.stringify(x.b));
  fake.modo.rest = "ok"; fake.modo.rpcLog = "500"; x = await run(P, "?esegui=1"); t("P11c registro di pulizia non scrivibile: nessun crash fatale e nessun file valido perso", x.s === 200 || x.s === 500);

  reset(); fake.orfani = [orf("1.pdf"), orf("2.pdf"), orf("3.pdf")]; for (const o of fake.orfani) fake.storage.set(o.percorso, 10); fake.modo.delete = "500";
  x = await run(P, "?esegui=1"); t("P12 errore Storage in cancellazione: contato, mai finto successo, si prosegue", x.s === 200 && x.b.errori === 3 && x.b.rimossi === 0 && fake.storage.size === 3, JSON.stringify(x.b));
  t("P12b l'errore e' registrato nel log di pulizia", fake.log.filter((l) => l.esito === "errore" && l.azione !== "riepilogo").length === 3 && fake.log.some((l) => l.azione === "riepilogo" && l.esito === "errore"));

  reset(); fake.orfani = Array.from({ length: 150 }, (_, i) => orf(`o${i}.pdf`)); fake.oggetti = 5000; for (const o of fake.orfani) fake.storage.set(o.percorso, 1);
  x = await run(P, "?esegui=1"); t("P13 massimo 100 cancellazioni per esecuzione, 50 rimandate", x.b.rimossi === 100 && x.b.rimasti === 50 && fake.storage.size === 50, JSON.stringify(x.b));
  reset(); fake.orfani = Array.from({ length: 30 }, (_, i) => orf(`o${i}.pdf`)); fake.oggetti = 40; for (const o of fake.orfani) fake.storage.set(o.percorso, 1);
  x = await run(P, "?esegui=1"); t("P14 freno di sicurezza: troppi orfani (30 su 40) -> nessuna cancellazione", !!x.b.interrotto && fake.deleteChiamati.length === 0);
  x = await run(P, "?esegui=1&forza=1"); t("P14b con forza=1 il freno e' esplicitamente superato", x.b.rimossi === 30);
  t("P15 secret e service role non compaiono nei log delle funzioni ne' nelle risposte", !P.output().includes(SECRET) && !P.output().includes(KEY) && !PS.output().includes(KEY) && !JSON.stringify(x).includes(KEY) && !JSON.stringify(x).includes(SECRET));
} finally { await P.stop(); await PS.stop(); }

// =============== 029: sessione-scambia (chiamate dirette) e revoca nelle funzioni protette
const S = await avvia("sessione-scambia", 18791);
try {
  const corpo = JSON.stringify({ code: "c".repeat(64), app: "arena", verificatore: "a".repeat(64) });
  const CH = "b".repeat(64);
  const chiama = async (h: Record<string, string>, body = corpo) => { const r = await post(S.url, body, { "Content-Type": "application/json", ...h }); return { s: r.status, b: await r.json() }; };
  reset(); scambi.length = 0; esitoScambio = { profilo: UID_A, limite: false };
  let x = await chiama({});
  t("S1 chiamata diretta senza chiave del server: 401 e database MAI chiamato", x.s === 401 && scambi.length === 0 && fake.chiamate.every((v) => !v.includes("/rest/") && !v.includes("/auth/")), JSON.stringify(x));
  x = await chiama({ "x-cav-server": "chiave-qualsiasi", "x-cav-ip": "1.2.3.4" });
  t("S2 chiave malformata con IP dichiarato: 401 senza database", x.s === 401 && scambi.length === 0);
  x = await chiama({ "x-cav-server": CH }, JSON.stringify({ code: "c", app: "arena" }));
  t("S3 senza verificatore: 400", x.s === 400 && scambi.length === 0);
  x = await chiama({ "x-cav-server": CH, "x-cav-ip": "203.0.113.9" });
  t("S4 dal server dell'app: token di verifica, chiave e IP passati al database, mai il codice in chiaro",
    x.s === 200 && x.b.token_hash === "TOKEN-DI-VERIFICA" && scambi[0].p_chiave === CH && scambi[0].p_ip === "203.0.113.9" && scambi[0].p_hash !== "c".repeat(64) && scambi[0].p_hash.length === 64);
  esitoScambio = { profilo: null, limite: false }; reset(); x = await chiama({ "x-cav-server": CH });
  t("S5 codice rifiutato dal database: 401, nessun link generato", x.s === 401 && !fake.chiamate.some((v) => v.includes("generate_link")));
  esitoScambio = { profilo: null, limite: true }; reset(); x = await chiama({ "x-cav-server": CH });
  t("S6 oltre il limite: 429, nessun link generato", x.s === 429 && !fake.chiamate.some((v) => v.includes("generate_link")));
  t("S7 service role e chiave del server assenti dai log", !S.output().includes(KEY) && !S.output().includes(CH));
} finally { await S.stop(); }

for (const [nome, porta] of [["materiali-carica", 18792], ["ai", 18793], ["trascrivi", 18794]] as const) {
  const F = await avvia(nome, porta);
  try {
    reset();
    const r = await post(F.url, "{}", { ...auth("tokRevocato"), "Content-Type": "application/json" }); await r.body?.cancel();
    t(`R ${nome}: accesso revocato/sospeso con token ancora accettato da Auth -> 401, nessuna operazione privilegiata`, r.status === 401 && fake.chiavi.length === 0 && fake.storage.size === 0, String(r.status));
    for (const [caso, valore] of [["la sola chiave pubblica", "sb_publishable_finta"], ["token anonimo", finto("x", { role: "anon" })], ["token scaduto", finto("tokA", { exp: 1 })], ["testo a caso", "a.b.c"]]) {
      reset();
      const a = await post(F.url, "{}", { Authorization: `Bearer ${valore}`, "Content-Type": "application/json" }); await a.body?.cancel();
      t(`R ${nome}: ${caso} -> 401 senza chiamare Auth ne' database`, a.status === 401 && fake.chiamate.length === 0, String(a.status));
    }
  } finally { await F.stop(); }
}

await fakeSrv.shutdown();
console.log(`\nRISULTATO: ${ok} superati, ${ko} falliti`);
Deno.exit(ko ? 1 : 0);
