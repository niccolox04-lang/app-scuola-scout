// TEST REALI su Supabase di STAGING (o locale). SOLO dati sintetici. NON eseguito finora: richiede uno stack Supabase che oggi non esiste.
// Dalla cartella app-materials:
//   STAGING_URL=https://<ref-staging>.supabase.co  STAGING_ANON=<publishable staging>  STAGING_SERVICE=<service role STAGING>
//   PULIZIA_SECRET=<secret staging>  STAGING_CONFIRM=SI  STADIO=pre027|post027  node scripts/staging/test-staging.mjs
// Opzioni: FASE_ORFANI=1 (cancellazione reale, solo di orfani sintetici dopo averli ringiovaniti/invecchiati via SQL: vedi STAGING-STORAGE.md)
// Le chiavi arrivano SOLO dall'ambiente del terminale: mai in file, mai nel frontend, mai stampate.
import { createClient } from "@supabase/supabase-js";
import { PDFDocument } from "pdf-lib";
import { zipSync, strToU8 } from "fflate";

const URL_ = (process.env.STAGING_URL ?? "").replace(/\/$/, ""), ANON = process.env.STAGING_ANON ?? "", SERVICE = process.env.STAGING_SERVICE ?? "", SECRET = process.env.PULIZIA_SECRET ?? "";
const STADIO = process.env.STADIO ?? "pre027";
// ---- protezioni: mai produzione
const PRODUZIONE = ["leiulwaaexzixkiemamq", "cav-study"];
if (!URL_ || !ANON || !SERVICE) { console.error("Mancano STAGING_URL / STAGING_ANON / STAGING_SERVICE."); process.exit(2); }
if (PRODUZIONE.some((p) => URL_.includes(p))) { console.error("RIFIUTO: l'URL e' quello di PRODUZIONE."); process.exit(2); }
const locale = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(URL_), hosted = /^https:\/\/[a-z0-9]+\.supabase\.co$/.test(URL_);
if (!locale && !hosted) { console.error("RIFIUTO: URL non riconosciuto come Supabase locale o hosted."); process.exit(2); }
if (process.env.STAGING_CONFIRM !== "SI") { console.error("Imposta STAGING_CONFIRM=SI per confermare che " + URL_ + " e' un ambiente di STAGING dedicato."); process.exit(2); }
if (!["pre027", "post027"].includes(STADIO)) { console.error("STADIO deve essere pre027 o post027."); process.exit(2); }

const MB = 1024 * 1024, FN = `${URL_}/functions/v1`;
let ok = 0, ko = 0;
const t = (n, c, x = "") => { c ? ok++ : ko++; console.log((c ? "PASS " : "FAIL ") + n + (x ? " — " + x : "")); };
const admin = createClient(URL_, SERVICE, { auth: { persistSession: false } });
const run = Date.now().toString(36);
const sint = (n) => `sintetico-${n}-${run}@lcavour.it`; // dominio richiesto dalla funzione; indirizzi inesistenti
const PWD = "Sint-" + crypto.randomUUID(); // password casuale, solo in memoria

async function utente(nome, sezione) {
  const { data, error } = await admin.auth.admin.createUser({ email: sint(nome), password: PWD, email_confirm: true, user_metadata: { nome: "Prova", cognome: nome.toUpperCase(), sezione } });
  if (error) throw new Error("createUser " + nome + ": " + error.message);
  const c = createClient(URL_, ANON, { auth: { persistSession: false } });
  const { data: s, error: e2 } = await c.auth.signInWithPassword({ email: sint(nome), password: PWD });
  if (e2) throw new Error("login " + nome + ": " + e2.message);
  return { id: data.user.id, token: s.session.access_token, c };
}
const carica = (tok, file, nome, tipo) => { const fd = new FormData(); fd.append("file", new File([file], nome, { type: tipo })); return fetch(`${FN}/materiali-carica`, { method: "POST", headers: { apikey: ANON, ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, body: fd }); };
const cat = (...p) => { const o = new Uint8Array(p.reduce((a, x) => a + x.length, 0)); let i = 0; for (const x of p) { o.set(x, i); i += x.length; } return o; };
const ascii = (s) => Uint8Array.from([...s].map((c) => c.charCodeAt(0)));
const be32 = (n) => Uint8Array.from([n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);

// ---- campioni sintetici, uno per formato consentito
const pdfDoc = await PDFDocument.create(); pdfDoc.addPage().drawText("Documento sintetico di prova"); const PDF = await pdfDoc.save();
const PNG = cat(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), be32(13), ascii("IHDR"), be32(100), be32(80), Uint8Array.from([8, 2, 0, 0, 0]), be32(0), be32(0), ascii("IDAT"), be32(0), be32(0), be32(0), ascii("IEND"), be32(0));
const JPG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]);
const WEBP = (() => { const c = cat(ascii("WEBP"), ascii("VP8 "), Uint8Array.from([4, 0, 0, 0, 1, 2, 3, 4])); return cat(ascii("RIFF"), Uint8Array.from([c.length & 255, (c.length >> 8) & 255, 0, 0]), c); })();
const GIF = cat(ascii("GIF89a"), Uint8Array.from([1, 0, 1, 0, 0, 0, 0, 0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 0x44, 1, 0, 0x3b]));
const ooxml = (parte, ct) => zipSync({ "[Content_Types].xml": strToU8(`<Types><Override PartName="/${parte}" ContentType="${ct}"/></Types>`), [parte]: strToU8("<x>contenuto sintetico</x>") });
const OLE = (flusso) => cat(Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), new Uint8Array(512), (() => { const u = new Uint8Array(flusso.length * 2); for (let i = 0; i < flusso.length; i++) u[i * 2] = flusso.charCodeAt(i); return u; })(), new Uint8Array(64));
const FORMATI = [["pdf", PDF], ["png", PNG], ["jpg", JPG], ["webp", WEBP], ["gif", GIF], ["txt", ascii("testo sintetico\n")], ["md", ascii("# titolo\n")], ["csv", ascii("a,b\n1,2\n")],
  ["docx", ooxml("word/document.xml", "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml")], ["xlsx", ooxml("xl/workbook.xml", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml")],
  ["pptx", ooxml("ppt/presentation.xml", "application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml")],
  ["doc", OLE("WordDocument")], ["xls", OLE("Workbook")], ["ppt", OLE("PowerPoint Document")]];
const grande = (n) => { const x = new Uint8Array(n); x.fill(65); return x; }; // testo ASCII da n byte

const creati = []; // utenti da rimuovere alla fine
try {
  const A = await utente("a", "A"), B = await utente("b", "B"), D = await utente("d", "A"); creati.push(A, B, D);
  const eso = async (uid) => (await admin.storage.from("materiali").list(uid, { limit: 1000 })).data ?? [];
  const byteDi = async (uid) => (await eso(uid)).reduce((a, o) => a + Number(o.metadata?.size ?? 0), 0);

  // 1. autenticazione reale
  let r = await carica(null, PDF, "x.pdf", "application/pdf"); t("T1a senza token: 401", r.status === 401);
  r = await carica("token-finto", PDF, "x.pdf", "application/pdf"); t("T1b token inventato: 401", r.status === 401);
  r = await carica(ANON, PDF, "x.pdf", "application/pdf"); t("T1c chiave anon usata come token utente: 401", r.status === 401 || r.status === 403, String(r.status));
  r = await fetch(`${FN}/materiali-carica`, { method: "GET", headers: { apikey: ANON, Authorization: `Bearer ${A.token}` } }); t("T1d GET: 405", r.status === 405);

  // 2. ogni formato consentito
  const percorsi = {};
  for (const [ext, b] of FORMATI) { r = await carica(A.token, b, `prova.${ext}`, "application/octet-stream"); const j = await r.json().catch(() => ({})); t(`T2 formato .${ext} accettato (MIME dichiarato falso/generico, decide il contenuto)`, r.status === 200 && j.percorso?.startsWith(A.id + "/"), r.status + " " + (j.mime ?? j.messaggio ?? "")); if (r.ok) percorsi[ext] = j; }
  // il MIME salvato nello Storage e' quello verificato dai byte
  const oggA = await eso(A.id); t("T2b gli oggetti nello Storage hanno metadata.size valorizzato e uguale ai byte inviati (PUNTO CRITICO per le quote)", oggA.length > 0 && oggA.every((o) => Number(o.metadata?.size) > 0) && Number(oggA.find((o) => o.name.endsWith("prova.pdf"))?.metadata?.size) === PDF.length, JSON.stringify(oggA.slice(0, 2).map((o) => o.metadata)));

  // 3. file camuffati
  const camuffati = [["eseguibile come pdf", cat(ascii("MZ"), new Uint8Array(300)), "a.pdf", "application/pdf"], ["html come png", ascii("<script>alert(1)</script>"), "a.png", "image/png"], ["pdf rinominato exe", PDF, "a.exe", "application/pdf"],
    ["docx senza parte word/", ooxml("xl/workbook.xml", "x"), "a.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"], ["zip generico come docx", zipSync({ "a.txt": strToU8("x") }), "a.docx", "application/zip"],
    ["docx con macro", zipSync({ "[Content_Types].xml": strToU8('<Override PartName="/word/document.xml"/>'), "word/document.xml": strToU8("<x/>"), "word/vbaProject.bin": strToU8("x") }), "a.docx", "application/octet-stream"],
    ["bomba zip (60 MB espansi in pochi KB)", zipSync({ "[Content_Types].xml": strToU8('<Override PartName="/word/document.xml"/>'), "word/document.xml": new Uint8Array(60 * MB) }, { level: 9 }), "a.docx", "application/octet-stream"], ["file vuoto", new Uint8Array(0), "a.pdf", "application/pdf"]];
  const prima = (await eso(A.id)).length;
  for (const [n, b, nome, tipo] of camuffati) { r = await carica(A.token, b, nome, tipo); await r.body?.cancel(); t(`T3 camuffato rifiutato: ${n}`, r.status >= 400 && r.status < 500, String(r.status)); }
  t("T3z nessun file dei camuffati e' finito nello Storage", (await eso(A.id)).length === prima);
  r = await carica(A.token, grande(5 * MB + 1), "g.txt", "text/plain"); await r.body?.cancel(); t("T3y 5 MB + 1 byte: 413", r.status === 413, String(r.status));

  // 4. quote reali (utente B, cartella vuota): 5 x 3 MB = 15 MB ok, il sesto rifiutato
  let passati = 0, ultimo = 0;
  for (let i = 0; i < 6; i++) { r = await carica(B.token, grande(3 * MB), `q${i}.txt`, "text/plain"); ultimo = r.status; if (r.ok) passati++; await r.body?.cancel(); }
  t("T4 quota 15 MB per utente: 5 file da 3 MB accettati, il sesto rifiutato con 507", passati === 5 && ultimo === 507, `passati=${passati}, ultimo=${ultimo}`);
  t("T4b byte realmente presenti nello Storage <= 15 MB", (await byteDi(B.id)) <= 15 * MB, String(await byteDi(B.id)));

  // 5. upload simultanei (utente D): 8 x 3 MB in parallelo -> mai oltre 15 MB
  const par = await Promise.all(Array.from({ length: 8 }, (_, i) => carica(D.token, grande(3 * MB), `p${i}.txt`, "text/plain").then(async (x) => { await x.body?.cancel(); return x.status; })));
  const usatoD = await byteDi(D.id);
  t("T5 8 upload simultanei da 3 MB: mai oltre 15 MB nello Storage, nessun errore 5xx inatteso", usatoD <= 15 * MB && par.filter((s) => s >= 500 && s !== 507).length === 0, `esiti=${par.join(",")} byte=${usatoD}`);

  // 6. record e blocco della sostituzione (utente A)
  const nuovoMat = async (u, perc, extra = {}) => u.c.from("materiali_materiali").insert({ owner_id: u.id, titolo: "Sintetico " + run, visibilita: "istituto", file_path: perc, file_nome: "prova.pdf", dimensione: 0, mime: "text/html", ...extra }).select("id,dimensione,mime").single();
  const hdr = (u) => createClient(URL_, ANON, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${u.token}` } } });
  A.c = hdr(A); B.c = hdr(B); D.c = hdr(D);
  const m1 = await nuovoMat(A, percorsi.pdf.percorso);
  t("T6a record valido; dimensione e MIME presi dallo Storage, non dal client (dichiarati 0 / text/html)", !m1.error && Number(m1.data.dimensione) === PDF.length && m1.data.mime === "application/pdf", JSON.stringify(m1.error ?? m1.data));
  const m2 = await nuovoMat(B, percorsi.png.percorso); t("T6b record di B che punta al file di A: rifiutato", !!m2.error, m2.error?.message ?? "ACCETTATO");
  const m3 = await nuovoMat(A, percorsi.pdf.percorso); t("T6c stesso file collegato a un secondo materiale: rifiutato", !!m3.error);
  const idM = m1.data?.id;
  // versioning SOSPESO (026): la sostituzione deve essere negata a tutti, per mancanza di EXECUTE
  const nv = (u, perc) => u.c.rpc("materiali_nuova_versione", { p_id: idM, p_file_path: perc, p_file_nome: "nuova.png", p_mime: "x", p_dimensione: 0 });
  const rv = await nv(A, percorsi.png.percorso); t("T6d versioning sospeso: l'autore non puo' sostituire il file (permission denied)", rv.error?.code === "42501", rv.error?.message ?? "ACCETTATA");
  const mat = (await A.c.from("materiali_materiali").select("versione,file_path").eq("id", idM).single()).data; const vers = await A.c.from("materiali_versioni").select("id").eq("materiale_id", idM);
  t("T6e materiale invariato (versione 1, file originale) e nessuna versione creata", mat?.versione === 1 && mat.file_path === percorsi.pdf.percorso && !vers.error && vers.data.length === 0, JSON.stringify(mat ?? vers.error));
  const rv2 = await nv(B, `${B.id}/inesistente.pdf`); t("T6f sostituzione da un altro utente: negata", rv2.error?.code === "42501", rv2.error?.message ?? "ACCETTATA");
  const up = await A.c.from("materiali_materiali").update({ file_path: percorsi.gif.percorso }).eq("id", idM); t("T6g UPDATE diretto di file_path: rifiutato", !!up.error);
  const del = await B.c.from("materiali_materiali").delete().eq("id", idM).select(); t("T6h B non puo' eliminare il materiale di A", (del.data ?? []).length === 0);
  const riservato = await nuovoMat(A, percorsi.gif.percorso, { visibilita: "classe" });

  // 7. RLS e download privati
  const firma = async (u, perc) => u.c.storage.from("materiali").createSignedUrl(perc, 120);
  const fa = await firma(A, percorsi.pdf.percorso); t("T7a il proprietario ottiene un URL firmato", !!fa.data?.signedUrl, fa.error?.message ?? "");
  if (fa.data?.signedUrl) { const g = await fetch(fa.data.signedUrl); const b = new Uint8Array(await g.arrayBuffer()); t("T7b l'URL firmato scarica i byte esatti", g.ok && b.length === PDF.length); const rotto = await fetch(fa.data.signedUrl.replace(/token=[^&]+/, "token=abc")); await rotto.body?.cancel(); t("T7c URL firmato manomesso: rifiutato", !rotto.ok); }
  const fb = await firma(B, percorsi.pdf.percorso); t("T7d materiale d'istituto: B ottiene l'URL (visibilita' voluta)", !fb.error);
  if (!riservato.error) { const fr = await firma(B, percorsi.gif.percorso); t("T7e materiale riservato alla classe A: B (sezione B) NON ottiene l'URL", !!fr.error || !fr.data?.signedUrl, fr.error?.message ?? ""); const fd = await firma(D, percorsi.gif.percorso); t("T7f stessa sezione (D, sezione A): ottiene l'URL (voluto)", !!fd.data?.signedUrl); }
  const anon = createClient(URL_, ANON, { auth: { persistSession: false } }); const fan = await anon.storage.from("materiali").createSignedUrl(percorsi.pdf.percorso, 60); t("T7g anonimo: nessun URL firmato", !fan.data?.signedUrl);
  const pubb = await fetch(`${URL_}/storage/v1/object/public/materiali/${percorsi.pdf.percorso}`); await pubb.body?.cancel(); t("T7h il bucket NON e' pubblico (URL pubblico rifiutato)", !pubb.ok, String(pubb.status));
  const lista = await anon.from("materiali_materiali").select("id").limit(1); t("T7i anonimo non legge la tabella materiali", (lista.data ?? []).length === 0);

  // 8. Storage: regole del bucket applicate dal vero Storage (aggirando la funzione, con service role)
  const dir = (n, b, tipo) => admin.storage.from("materiali").upload(`${A.id}/diretto-${n}`, b, { contentType: tipo });
  const s1 = await dir("grande.txt", grande(5 * MB + 1024), "text/plain"); t("T8a Storage rifiuta oltre 5 MB (limite del bucket)", !!s1.error, s1.error?.message ?? "ACCETTATO");
  const s2 = await dir("html.html", ascii("<b>x</b>"), "text/html"); t("T8b Storage rifiuta un MIME non consentito (text/html)", !!s2.error, s2.error?.message ?? "ACCETTATO");
  // 9. upload diretto dell'utente (la 027)
  const d = await A.c.storage.from("materiali").upload(`${A.id}/diretto-utente.txt`, new Blob(["x"], { type: "text/plain" }));
  if (STADIO === "pre027") t("T9 PRIMA della 027 l'upload diretto autenticato e' ancora possibile (atteso)", !d.error, d.error?.message ?? "");
  else { t("T9 DOPO la 027 l'upload diretto autenticato e' RIFIUTATO", !!d.error, d.error?.message ?? "ACCETTATO!"); const dB = await B.c.storage.from("materiali").upload(`${A.id}/altrui.txt`, new Blob(["x"], { type: "text/plain" })); t("T9b upload nella cartella altrui rifiutato", !!dB.error); }
  const eld = await B.c.storage.from("materiali").remove([percorsi.pdf.percorso]); const ancora = (await eso(A.id)).some((o) => percorsi.pdf.percorso.endsWith(o.name)); t("T9c B non puo' cancellare file di A dallo Storage", ancora, JSON.stringify(eld.error ?? ""));

  // 10. pulizia: protezione e dry-run (nessuna cancellazione)
  const pul = (h, q = "") => fetch(`${FN}/materiali-pulizia${q}`, { method: "POST", headers: { apikey: ANON, ...h } });
  r = await pul({}); await r.body?.cancel(); t("T10a pulizia senza secret: 401", r.status === 401, String(r.status));
  r = await pul({ "x-pulizia-secret": "sbagliato" }); await r.body?.cancel(); t("T10b pulizia con secret errato: 401", r.status === 401);
  r = await pul({ Authorization: `Bearer ${A.token}` }); await r.body?.cancel(); t("T10c pulizia con il JWT di un utente ma senza secret: 401", r.status === 401);
  if (SECRET) {
    const n0 = (await eso(A.id)).length + (await eso(B.id)).length;
    r = await pul({ "x-pulizia-secret": SECRET }); const j = await r.json().catch(() => ({})); t("T10d dry-run (predefinito): 200, esegui=false, nessuna cancellazione", r.status === 200 && j.esegui === false && j.rimossi === 0, JSON.stringify(j));
    t("T10e dopo il dry-run i file sintetici ci sono tutti", (await eso(A.id)).length + (await eso(B.id)).length === n0);
    r = await pul({ "x-pulizia-secret": SECRET }, "?esegui=0"); const j2 = await r.json().catch(() => ({})); t("T10f ?esegui=0 resta dry-run", j2.esegui === false);
    if (process.env.FASE_ORFANI === "1") {
      // cancellazione reale SOLO se tutti gli orfani individuati sono sintetici (percorso che inizia con un utente di questa esecuzione)
      const prefissi = [A.id, B.id, D.id];
      const { data: log } = await admin.schema("public").from("materiali_pulizia_log").select("percorso,azione").eq("esecuzione", j.esecuzione).eq("azione", "individuato");
      const estranei = (log ?? []).filter((l) => !prefissi.some((p) => l.percorso?.startsWith(p + "/")));
      if (estranei.length > 0) t("T10g FASE_ORFANI annullata: orfani non sintetici presenti (" + estranei.length + ")", false, "nessuna cancellazione eseguita");
      else { r = await pul({ "x-pulizia-secret": SECRET }, "?esegui=1"); const j3 = await r.json().catch(() => ({})); t("T10g pulizia reale: rimossi solo orfani sintetici", r.status === 200 && j3.errori === 0, JSON.stringify(j3)); }
    }
  } else console.log("SKIP T10d-g: PULIZIA_SECRET non impostato");
} finally {
  for (const u of creati) await admin.auth.admin.deleteUser(u.id).catch(() => undefined); // il cascade toglie i record; i file sintetici li togliamo qui sotto
  for (const u of creati) { const { data } = await admin.storage.from("materiali").list(u.id, { limit: 1000 }); if (data?.length) await admin.storage.from("materiali").remove(data.map((o) => `${u.id}/${o.name}`)).catch(() => undefined); }
}
console.log(`\nRISULTATO (${STADIO}): ${ok} superati, ${ko} falliti`); process.exit(ko ? 1 : 0);
