// TEST UNITARI + BACKEND SIMULATO del verificatore canonico, di `materiali-carica`, della pulizia orfani e del rollback client.
// Nessuna rete, nessun database. Non sostituiscono le prove su Supabase reale (vedi GUIDA-STORAGE.md).
import { PDFDocument, StandardFonts } from "pdf-lib";
import { zipSync, strToU8, Zip, ZipDeflate } from "fflate";
import { verificaBytes } from "../../supabase/functions/_shared/formati.ts";
import { gestisci, QUOTA_UTENTE, TETTO_TOTALE, type Deps } from "../../supabase/functions/materiali-carica/handler.ts";
import { eseguiPulizia, type Deps as DepsPulizia } from "../../supabase/functions/materiali-pulizia/handler.ts";
import { chiamaFunzione } from "../src/lib/funzione.ts";
import { readFileSync, readdirSync } from "node:fs";

let ok = 0, ko = 0;
const t = (nome: string, cond: boolean, extra = "") => { cond ? ok++ : ko++; console.log((cond ? "PASS " : "FAIL ") + nome + (extra ? " — " + extra : "")); };
const MB = 1024 * 1024;
const ascii = (s: string) => Uint8Array.from([...s].map((c) => c.charCodeAt(0)));
const cat = (...p: Uint8Array[]) => { const o = new Uint8Array(p.reduce((a, x) => a + x.length, 0)); let i = 0; for (const x of p) { o.set(x, i); i += x.length; } return o; };
const be32 = (n: number) => Uint8Array.from([n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);

// ---------- campioni validi
const pdfDoc = await PDFDocument.create(); const fnt = await pdfDoc.embedFont(StandardFonts.Helvetica); pdfDoc.addPage().drawText("Gallia est omnis divisa", { x: 20, y: 700, size: 12, font: fnt });
const PDF = await pdfDoc.save();
const PNG = cat(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), be32(13), ascii("IHDR"), be32(100), be32(80), Uint8Array.from([8, 2, 0, 0, 0]), be32(0), be32(0), ascii("IDAT"), be32(0), be32(0), be32(0), ascii("IEND"), be32(0));
const JPG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]);
const WEBP = (() => { const corpo = cat(ascii("WEBP"), ascii("VP8 "), Uint8Array.from([4, 0, 0, 0, 1, 2, 3, 4])); return cat(ascii("RIFF"), Uint8Array.from([corpo.length & 255, (corpo.length >> 8) & 255, 0, 0]), corpo); })();
const GIF = cat(ascii("GIF89a"), Uint8Array.from([1, 0, 1, 0, 0, 0, 0, 0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 0x44, 1, 0, 0x3b]));
const ooxml = (parte: string, ct: string) => zipSync({ "[Content_Types].xml": strToU8(`<Types><Override PartName="/${parte}" ContentType="${ct}"/></Types>`), [parte]: strToU8("<x>contenuto</x>") });
const DOCX = ooxml("word/document.xml", "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml");
const XLSX = ooxml("xl/workbook.xml", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml");
const PPTX = ooxml("ppt/presentation.xml", "application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml");
const OLE = (flusso: string) => cat(Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), new Uint8Array(512), (() => { const u = new Uint8Array(flusso.length * 2); for (let i = 0; i < flusso.length; i++) u[i * 2] = flusso.charCodeAt(i); return u; })(), new Uint8Array(64));
const EXE = cat(ascii("MZ"), Uint8Array.from([0x90, 0, 3, 0, 0, 0, 4, 0, 0, 0, 0xff, 0xff]), new Uint8Array(200));
const ELF = cat(Uint8Array.from([0x7f]), ascii("ELF"), new Uint8Array(100));
const v = (n: string, b: Uint8Array) => verificaBytes(n, b);

// ================= A. UNITARI: verificatore server (canonico)
t("A1 PDF valido", v("a.pdf", PDF).ok);
t("A2 PDF falsificato (testo)", !v("a.pdf", ascii("non sono un pdf")).ok);
t("A3 PDF con JavaScript rifiutato", !v("a.pdf", cat(ascii("%PDF-1.4\n1 0 obj<</Type/Catalog/OpenAction<</S/JavaScript/JS(app.alert(1))>>>>endobj\ntrailer<<>>\n%%EOF"))).ok);
t("A4 PDF troncato (senza %%EOF) rifiutato", !v("a.pdf", PDF.subarray(0, PDF.length - 3000 > 0 ? PDF.length - 3000 : 40)).ok);
t("A5 PNG valido", v("a.png", PNG).ok);
t("A6 JPEG valido", v("a.jpg", JPG).ok);
t("A7 WebP valido", v("a.webp", WEBP).ok);
t("A8 GIF valido", v("a.gif", GIF).ok);
t("A9 PNG camuffato da JPG rifiutato", !v("a.jpg", PNG).ok);
t("A10 JPEG camuffato da PNG rifiutato", !v("a.png", JPG).ok);
t("A11 PNG troncato (senza IEND) rifiutato", !v("a.png", PNG.subarray(0, PNG.length - 12)).ok);
t("A12 DOCX valido", v("a.docx", DOCX).ok);
t("A13 XLSX valido", v("a.xlsx", XLSX).ok);
t("A14 PPTX valido", v("a.pptx", PPTX).ok);
t("A15 ZIP generico rinominato .docx rifiutato", !v("a.docx", zipSync({ "foto.txt": strToU8("x") })).ok);
t("A16 XLSX rinominato .docx rifiutato", !v("a.docx", XLSX).ok);
t("A17 DOCX rinominato .pptx rifiutato", !v("a.pptx", DOCX).ok);
t("A18 DOCX con vbaProject.bin (macro) rifiutato", !v("a.docx", zipSync({ "[Content_Types].xml": strToU8('<Types><Override PartName="/word/document.xml"/></Types>'), "word/document.xml": strToU8("<d/>"), "word/vbaProject.bin": new Uint8Array([1, 2, 3]) })).ok);
t("A19 DOCX con eseguibile interno rifiutato", !v("a.docx", zipSync({ "[Content_Types].xml": strToU8('<Types><Override PartName="/word/document.xml"/></Types>'), "word/document.xml": strToU8("<d/>"), "word/embeddings/x.exe": EXE })).ok);
t("A20 ZIP con percorso '..' rifiutato", !v("a.docx", zipSync({ "[Content_Types].xml": strToU8('<Types><Override PartName="/word/document.xml"/></Types>'), "word/document.xml": strToU8("<d/>"), "../evil.txt": strToU8("x") })).ok);
// ZIP con voci di soli zeri compresse a blocchi: stessa "bomba", senza tenere in memoria il contenuto espanso
const zipDiZeri = (parti: Record<string, Uint8Array | number>) => {
  const pezzi: Uint8Array[] = [], blocco = new Uint8Array(MB);
  const z = new Zip((e, d) => { if (e) throw e; pezzi.push(d); });
  for (const [nome, v] of Object.entries(parti)) {
    const voce = new ZipDeflate(nome, { level: 9 }); z.add(voce);
    if (typeof v !== "number") voce.push(v, true);
    else for (let i = 0; i < v; i++) voce.push(blocco.slice(), i === v - 1);
  }
  z.end(); return cat(...pezzi);
};
const bomba = zipDiZeri({ "[Content_Types].xml": strToU8('<Types><Override PartName="/word/document.xml"/></Types>'), "word/document.xml": strToU8("<d/>"), "word/enorme.bin": 130 });
t("A21 ZIP bomb (130 MB espansi in pochi KB) rifiutato", bomba.length < 5 * MB && !v("a.docx", bomba).ok, `${bomba.length} byte compressi`);
const bombaParte = zipDiZeri({ "[Content_Types].xml": strToU8('<Types><Override PartName="/word/document.xml"/></Types>'), "word/document.xml": 60 });
const t0b = performance.now(); const vb = v("a.docx", bombaParte);
t("A21b ZIP bomb sulla parte che serve (60 MB, oltre il tetto di 50 MB): rifiutata SENZA decomprimerla (< 500 ms)", !vb.ok && performance.now() - t0b < 500, `${Math.round(performance.now() - t0b)} ms`);
t("A22 DOC (OLE con WordDocument) valido", v("a.doc", OLE("WordDocument")).ok);
t("A23 XLS (OLE con Workbook) valido", v("a.xls", OLE("Workbook")).ok);
t("A24 PPT (OLE con PowerPoint Document) valido", v("a.ppt", OLE("PowerPoint Document")).ok);
t("A25 OLE di un altro tipo rinominato .doc rifiutato", !v("a.doc", OLE("Workbook")).ok);
t("A26 DOC con macro VBA rifiutato", !v("a.doc", cat(OLE("WordDocument"), OLE("_VBA_PROJECT"))).ok);
for (const e of ["pdf", "png", "jpg", "jpeg", "webp", "gif", "docx", "xlsx", "pptx", "doc", "xls", "ppt", "txt", "csv", "md"]) t(`A27 eseguibile Windows rinominato .${e} rifiutato`, !v("a." + e, EXE).ok);
t("A28 ELF rinominato .txt rifiutato", !v("a.txt", ELF).ok);
t("A29 TXT valido UTF-8", v("a.txt", strToU8("Appunti: ἀρετή, virtù")).ok);
t("A30 TXT con byte non UTF-8 rifiutato", !v("a.txt", Uint8Array.from([0x41, 0xff, 0xfe, 0x42])).ok);
t("A31 file vuoto rifiutato", !v("a.pdf", new Uint8Array(0)).ok);
t("A32 oltre 5 MB rifiutato", !v("a.txt", new Uint8Array(5 * MB + 1).fill(65)).ok);
t("A33 esattamente 5 MB accettato", v("a.txt", new Uint8Array(5 * MB).fill(65)).ok);
t("A34 audio/video/archivi non consentiti", ["mp3", "mp4", "zip", "rar", "exe", "html", "svg", "js"].every((e) => !v("a." + e, ascii("x")).ok));
t("A35 il MIME restituito viene dal contenuto, non dal chiamante", (() => { const r = v("a.png", PNG); return r.ok && r.mime === "image/png"; })());

// ================= B. BACKEND SIMULATO: Edge Function materiali-carica
type Oggetto = { percorso: string; byte: number };
function mondo(inizialeUtente = 0, inizialeGlobale = 0, opzioni: { ritardo?: number; erroreStorage?: string; crea?: Deps["crea"]; haRecord?: Deps["haRecord"]; rimuoviFallisce?: boolean; eliminabile?: boolean; percorsi?: string[] | null } = {}) {
  const oggetti: Oggetto[] = []; const falliti: string[] = [];
  const fissoUtente = inizialeUtente, fissoGlob = inizialeGlobale;
  const usato = (uid: string) => fissoUtente + oggetti.filter((o) => o.percorso.startsWith(uid + "/")).reduce((a, o) => a + o.byte, 0);
  const totale = () => fissoGlob + oggetti.reduce((a, o) => a + o.byte, 0);
  let n = 0;
  const deps: Deps = {
    utente: async (req) => (req.headers.get("authorization") === "Bearer ok" ? { id: "u1", email: "a@lcavour.it" } : req.headers.get("authorization") === "Bearer ok2" ? { id: "u2", email: "b@lcavour.it" } : null),
    spazio: async (uid) => ({ usato_utente: usato(uid), usato_totale: totale() }),
    carica: async (p, b) => { if (opzioni.ritardo) await new Promise((r) => setTimeout(r, opzioni.ritardo)); if (opzioni.erroreStorage) return { ok: false, stato: 500, messaggio: opzioni.erroreStorage }; oggetti.push({ percorso: p, byte: b.length }); return { ok: true, stato: 200 }; },
    rimuovi: async (p) => { if (opzioni.rimuoviFallisce) return false; const i = oggetti.findIndex((o) => o.percorso === p); if (i >= 0) oggetti.splice(i, 1); return true; },
    crea: opzioni.crea ?? (async () => ({ id: "m1" })),
    haRecord: opzioni.haRecord ?? (async () => false),
    percorsi: async () => (opzioni.percorsi === undefined ? ["u1/a", "u1/b"] : opzioni.percorsi),
    elimina: async () => opzioni.eliminabile ?? true,
    registraFallito: async (_u, f, m) => { falliti.push(f + ":" + m); },
    adesso: () => 1000, casuale: () => String(++n),
  };
  return { oggetti, falliti, deps, usato, totale };
}
const richiesta = (file: File | null, auth = "Bearer ok", extra: Record<string, string> = {}) => { const fd = new FormData(); if (file) fd.append("file", file); fd.append("scheda", JSON.stringify({ titolo: "Prova", materia: "Latino", descrizione: "", tag: ["A"], visibilita: "istituto" })); return new Request("http://x/materiali-carica", { method: "POST", headers: { authorization: auth, ...extra }, body: fd }); };
const file = (b: Uint8Array, nome: string, tipo = "application/octet-stream") => new File([b as BlobPart], nome, { type: tipo });

{ const m = mondo(); const r = await gestisci(richiesta(file(PDF, "appunti.pdf"), "Bearer no"), m.deps); t("B1 senza login: 401", r.stato === 401 && m.oggetti.length === 0); }
{ const m = mondo(); const r = await gestisci(richiesta(file(PDF, "Appunti di Latino.pdf", "text/html")), m.deps);
  t("B2 PDF valido caricato anche con MIME dichiarato falso", r.stato === 200 && r.corpo.mime === "application/pdf" && String(r.corpo.percorso).startsWith("u1/") && m.oggetti.length === 1); }
{ const m = mondo(); const r = await gestisci(richiesta(file(EXE, "relazione.pdf", "application/pdf")), m.deps);
  t("B3 eseguibile con estensione e MIME da PDF: 422 e nulla salvato", r.stato === 422 && m.oggetti.length === 0 && m.falliti.length === 1); }
{ const m = mondo(); const r = await gestisci(richiesta(file(zipSync({ "a.txt": strToU8("x") }), "tesi.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document")), m.deps); t("B4 ZIP generico come DOCX: 422", r.stato === 422 && m.oggetti.length === 0); }
{ const m = mondo(); const r = await gestisci(richiesta(file(new Uint8Array(0), "vuoto.pdf")), m.deps); t("B5 file vuoto: 422", r.stato === 422); }
{ const m = mondo(); const r = await gestisci(richiesta(file(new Uint8Array(5 * MB + 10).fill(65), "grande.txt")), m.deps); t("B6 file oltre 5 MB: 413", r.stato === 413 && m.oggetti.length === 0); }
{ const m = mondo(); const r = await gestisci(richiesta(file(PDF, "a.pdf"), "Bearer ok", { "content-length": String(50 * MB) }), m.deps); t("B7 Content-Length dichiarato enorme: 413 senza leggere il corpo", r.stato === 413); }
{ const m = mondo(); const r = await gestisci(richiesta(null), m.deps); t("B8 richiesta senza file: 400", r.stato === 400); }
{ const m = mondo(); const corpo = new ReadableStream({ start(c) { c.enqueue(ascii("--b\r\nContent-Disposition: form-data; name=\"file\"; filename=\"a.pdf\"\r\n\r\n%PDF-1.4 meta")); c.error(new Error("connessione interrotta")); } });
  const req = new Request("http://x/", { method: "POST", headers: { authorization: "Bearer ok", "content-type": "multipart/form-data; boundary=b" }, body: corpo, duplex: "half" } as RequestInit);
  const r = await gestisci(req, m.deps); t("B9 upload interrotto a meta': 400 e nulla salvato", r.stato === 400 && m.oggetti.length === 0); }
{ const m = mondo(14.5 * MB); const r = await gestisci(richiesta(file(new Uint8Array(1 * MB).fill(65), "a.txt")), m.deps); t("B10 quota personale (14,5 + 1 MB > 15): 507", r.stato === 507 && r.corpo.error === "quota_utente" && m.oggetti.length === 0); }
{ const m = mondo(14 * MB); const r = await gestisci(richiesta(file(new Uint8Array(1 * MB).fill(65), "a.txt")), m.deps); t("B11 quota personale esattamente al limite (14 + 1 MB = 15): accettato", r.stato === 200); }
{ const m = mondo(0, 799.5 * MB); const r = await gestisci(richiesta(file(new Uint8Array(1 * MB).fill(65), "a.txt")), m.deps); t("B12 quota globale (799,5 + 1 MB > 800): 507", r.stato === 507 && r.corpo.error === "quota_globale"); }
{ const m = mondo(0, 0, { erroreStorage: "53100 Spazio personale esaurito" }); const r = await gestisci(richiesta(file(PDF, "a.pdf")), m.deps); t("B13 quota rifiutata dal trigger del database: 507 con messaggio chiaro", r.stato === 507 && m.falliti.some((x) => x.startsWith("storage"))); }
{ const m = mondo(0, 0, { erroreStorage: "boom" }); const r = await gestisci(richiesta(file(PDF, "a.pdf")), m.deps); t("B14 errore generico dello Storage: 502, registrato", r.stato === 502 && m.falliti.length === 1); }
{ // upload simultanei: due file da 1 MB per lo stesso utente con 13,5 MB gia' usati (quota 15): entrambi superano il controllo iniziale
  const m = mondo(13.5 * MB, 0, { ritardo: 10 });
  const [a, b] = await Promise.all([gestisci(richiesta(file(new Uint8Array(1 * MB).fill(65), "a.txt")), m.deps), gestisci(richiesta(file(new Uint8Array(1 * MB).fill(66), "b.txt")), m.deps)]);
  t("B15 due upload simultanei oltre quota: mai superamento permanente", m.usato("u1") <= QUOTA_UTENTE, `usato finale ${(m.usato("u1") / MB).toFixed(1)} MB; esiti ${a.stato}/${b.stato}`);
  t("B15b almeno uno dei due simultanei e' stato respinto", a.stato === 507 || b.stato === 507);
}
{ const m = mondo(0, 799 * MB, { ritardo: 10 });
  const rs = await Promise.all([1, 2, 3].map((i) => gestisci(richiesta(file(new Uint8Array(MB).fill(60 + i), `f${i}.txt`), i % 2 ? "Bearer ok" : "Bearer ok2"), m.deps)));
  t("B16 tre upload simultanei di utenti diversi sul tetto globale: mai oltre 800 MB", m.totale() <= TETTO_TOTALE, `totale finale ${(m.totale() / MB).toFixed(1)} MB; esiti ${rs.map((x) => x.stato).join("/")}`); }

// ================= C. Scheda e file come un'unica operazione; eliminazione
{ let rec: any; const m = mondo(0, 0, { crea: async (tok, r) => { rec = { tok, ...r }; return { id: "m9" }; } }); const r = await gestisci(richiesta(file(PDF, "a.pdf")), m.deps);
  t("C1 scheda creata col token dell'utente, owner/percorso/MIME decisi dal server", r.stato === 200 && r.corpo.id === "m9" && rec.tok === "ok" && rec.owner_id === "u1" && rec.file_path === r.corpo.percorso && rec.mime === "application/pdf" && rec.tag.join() === "a"); }
{ const m = mondo(0, 0, { crea: async () => ({ messaggio: "Limite giornaliero raggiunto" }) }); const r = await gestisci(richiesta(file(PDF, "a.pdf")), m.deps);
  t("C2 scheda rifiutata: file rimosso, nessun orfano, messaggio all'utente", r.stato === 422 && m.oggetti.length === 0 && /Limite giornaliero/.test(String(r.corpo.messaggio))); }
{ const m = mondo(0, 0, { crea: async () => { throw new Error("rete"); } }); const r = await gestisci(richiesta(file(PDF, "a.pdf")), m.deps); t("C3 risposta persa e scheda assente: file rimosso", r.stato === 422 && m.oggetti.length === 0); }
{ const m = mondo(0, 0, { crea: async () => ({ incerto: true }), haRecord: async () => true }); const r = await gestisci(richiesta(file(PDF, "a.pdf")), m.deps); t("C4 risposta persa ma scheda presente: file conservato, successo", r.stato === 200 && m.oggetti.length === 1); }
{ const m = mondo(0, 0, { crea: async () => ({ incerto: true }), haRecord: async () => { throw new Error("db"); } }); const r = await gestisci(richiesta(file(PDF, "a.pdf")), m.deps); t("C5 esito non verificabile: il file NON si cancella", r.stato === 502 && r.corpo.error === "esito_incerto" && m.oggetti.length === 1); }
{ const m = mondo(0, 0, { crea: async () => ({}), rimuoviFallisce: true }); const r = await gestisci(richiesta(file(PDF, "a.pdf")), m.deps); t("C6 rimozione fallita: registrata per la pulizia", r.stato === 422 && m.falliti.some((x) => x.includes("pulizia"))); }
{ const m = mondo(); const fd = new FormData(); fd.append("file", file(PDF, "a.pdf")); const r = await gestisci(new Request("http://x/", { method: "POST", headers: { authorization: "Bearer ok" }, body: fd }), m.deps); t("C7 scheda mancante: 400, nulla caricato", r.stato === 400 && m.oggetti.length === 0); }
const elimina = (corpo: unknown, auth = "Bearer ok") => new Request("http://x/", { method: "POST", headers: { authorization: auth, "content-type": "application/json" }, body: JSON.stringify(corpo) });
const ID = "11111111-1111-1111-1111-111111111111";
{ const m = mondo(); m.oggetti.push({ percorso: "u1/a", byte: 1 }, { percorso: "u1/b", byte: 1 }); const r = await gestisci(elimina({ azione: "elimina", id: ID }), m.deps); t("C8 eliminazione autorizzata: scheda e file rimossi", r.stato === 200 && r.corpo.file_rimossi === 2 && m.oggetti.length === 0); }
{ const m = mondo(0, 0, { eliminabile: false }); m.oggetti.push({ percorso: "u1/a", byte: 1 }); const r = await gestisci(elimina({ azione: "elimina", id: ID }, "Bearer ok2"), m.deps); t("C9 il database nega: 403 e nessun file toccato", r.stato === 403 && m.oggetti.length === 1); }
{ const m = mondo(0, 0, { percorsi: null }); const r = await gestisci(elimina({ azione: "elimina", id: ID }), m.deps); t("C10 materiale non visibile: 404", r.stato === 404); }
{ const m = mondo(); const r = await gestisci(elimina({ azione: "elimina", id: "x&or=1" }), m.deps); t("C11 identificativo non valido: 400", r.stato === 400); }
{ const m = mondo(); const r = await gestisci(elimina({ azione: "elimina", id: ID }, "Bearer no"), m.deps); t("C12 eliminazione senza login: 401", r.stato === 401); }
{ const m = mondo(0, 0, { rimuoviFallisce: true }); const r = await gestisci(elimina({ azione: "elimina", id: ID }), m.deps); t("C13 file non rimossi: dichiarati", r.stato === 200 && r.corpo.file_rimasti === 2); }

// ================= D. BACKEND SIMULATO: pulizia orfani (l'età di 7 giorni è testata nell'SQL, vedi test:sql)
function pulizia(opz: { orfani: { percorso: string; dimensione: number }[]; conRecord?: string[]; oggetti?: number; erroreRecord?: string[]; erroreStorage?: Record<string, number> }) {
  const log: string[] = []; const rimossi: string[] = []; const orfani = [...opz.orfani];
  const deps: DepsPulizia = {
    orfani: async () => orfani.filter((o) => !rimossi.includes(o.percorso)),
    conteggio: async () => ({ oggetti: opz.oggetti ?? 1000 }),
    haRecord: async (p) => { if (opz.erroreRecord?.includes(p)) throw new Error("db non raggiungibile"); return !!opz.conRecord?.includes(p); },
    rimuovi: async (p) => { const s = opz.erroreStorage?.[p]; if (s) return { ok: s === 404, stato: s }; rimossi.push(p); return { ok: true, stato: 200 }; },
    log: async (a, p, _d, e, det) => { log.push(`${a}:${p}:${e}:${det}`); },
  };
  return { deps, log, rimossi };
}
const O = (...p: string[]) => p.map((percorso) => ({ percorso, dimensione: 1000 }));
{ const m = pulizia({ orfani: O("u1/a", "u1/b") }); const r = await eseguiPulizia(m.deps, false); t("D1 prova a secco: individua e registra ma non cancella", r.individuati === 2 && m.rimossi.length === 0 && m.log.length === 2 && !r.esegui); }
{ const m = pulizia({ orfani: O("u1/a", "u1/b") }); const r = await eseguiPulizia(m.deps, true); t("D2 modalita' effettiva: rimuove e registra", r.rimossi === 2 && m.rimossi.length === 2 && r.byte_liberati === 2000); }
{ const m = pulizia({ orfani: O("u1/a", "u1/valido"), conRecord: ["u1/valido"] }); const r = await eseguiPulizia(m.deps, true); t("D3 se un record esiste al ricontrollo il file NON viene cancellato", m.rimossi.join() === "u1/a" && r.saltati === 1); }
{ const m = pulizia({ orfani: O("u1/a"), erroreRecord: ["u1/a"] }); const r = await eseguiPulizia(m.deps, true); t("D4 verifica del record impossibile: nel dubbio non si cancella", m.rimossi.length === 0 && r.errori === 1); }
{ const m = pulizia({ orfani: O("u1/a", "u1/b", "u1/c"), erroreStorage: { "u1/b": 500, "u1/c": 404 } }); const r = await eseguiPulizia(m.deps, true); t("D5 errori parziali: gli altri file proseguono; 404 = gia' rimosso", r.rimossi === 2 && r.errori === 1 && m.rimossi.join() === "u1/a" && m.log.some((x) => x.includes("u1/b") && x.includes(":errore:"))); }
{ const m = pulizia({ orfani: O("u1/a", "u1/b") }); await eseguiPulizia(m.deps, true); const r2 = await eseguiPulizia(m.deps, true); t("D6 seconda esecuzione identica: nessun effetto collaterale (idempotente)", r2.individuati === 0 && r2.rimossi === 0 && m.rimossi.length === 2); }
{ const grandi = Array.from({ length: 150 }, (_, i) => ({ percorso: `u1/f${i}`, dimensione: 10 })); const m = pulizia({ orfani: grandi, oggetti: 10000 }); const r = await eseguiPulizia(m.deps, true); t("D7 al massimo 100 file per esecuzione, il resto alla successiva", r.rimossi === 100 && r.rimasti === 50); }
{ const grandi = Array.from({ length: 60 }, (_, i) => ({ percorso: `u1/f${i}`, dimensione: 10 })); const m = pulizia({ orfani: grandi, oggetti: 100 }); const r = await eseguiPulizia(m.deps, true); t("D8 anomalia (60 orfani su 100 file): nessuna cancellazione senza 'forza'", m.rimossi.length === 0 && !!r.interrotto); }
{ const grandi = Array.from({ length: 60 }, (_, i) => ({ percorso: `u1/f${i}`, dimensione: 10 })); const m = pulizia({ orfani: grandi, oggetti: 100 }); const r = await eseguiPulizia(m.deps, false); t("D9 la prova a secco non e' bloccata dalla guardia di anomalia", r.individuati === 60 && !r.interrotto); }

// ---- frontend: solo la funzione, versioning sospeso
{
  let visto: RequestInit | undefined, n = 0;
  const risposta = (stato: number, corpo: unknown) => (async (_u: unknown, o?: RequestInit) => { n++; visto = o; return new Response(JSON.stringify(corpo), { status: stato }); }) as typeof fetch;
  const okk = await chiamaFunzione<{ id: string }>("http://x", "tok", "anon", "{}", risposta(200, { id: "m1" }));
  t("F1 il client invia il token dell'utente", okk.id === "m1" && (visto!.headers as Record<string, string>).Authorization === "Bearer tok");
  let e1 = ""; n = 0; try { await chiamaFunzione("http://x", "tok", "anon", new FormData(), risposta(507, { messaggio: "Spazio personale esaurito" })); } catch (e) { e1 = (e as Error).message; }
  t("F2 errore del server mostrato com'e', un solo tentativo", e1 === "Spazio personale esaurito" && n === 1, e1);
  let e2 = ""; try { await chiamaFunzione("http://x", "t", "a", "{}", (async () => { throw new TypeError("x"); }) as typeof fetch); } catch (e) { e2 = (e as Error).message; }
  t("F3 rete assente: messaggio comprensibile", /Connessione/.test(e2));
  const sorgenti = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((x) => x.isDirectory() ? sorgenti(`${d}/${x.name}`) : [readFileSync(`${d}/${x.name}`, "utf8")]);
  const src = sorgenti("src").join("\n");
  t("F4 il frontend non scrive nello Storage e non chiama materiali_nuova_versione", !/materiali_nuova_versione|storage\s*\.from\([^)]*\)\s*\.(upload|update|move|copy|remove)\(/.test(src));
  t("F5 il caricamento passa da materiali-carica", /\/materiali-carica`/.test(src));
  t("F6 la pagina del materiale spiega che la sostituzione e' temporaneamente non disponibile", /sostituzione del file è temporaneamente non disponibile/.test(readFileSync("src/pages/MaterialDetail.tsx", "utf8")));
}

console.log(`\n${ok} superati, ${ko} falliti`);
process.exit(ko ? 1 : 0);
