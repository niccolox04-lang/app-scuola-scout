// COPIA GENERATA da supabase/functions/_shared/formati.ts con `npm run sync:formati`. NON modificare qui.
// VERIFICATORE CANONICO dei file di CAV Materials. Gira nella Edge Function `materiali-carica` (controllo autorevole)
// e, tramite `npm run sync:formati`, anche nel browser (solo per dare un errore subito all'utente: NON e' una protezione).
// NON si fida di estensione, MIME dichiarato o nome: guarda solo i byte. Un formato non verificabile adeguatamente viene rifiutato.
// File copiato in app-materials/src/lib/formati.ts: non modificare la copia a mano.
import { unzipSync } from "fflate";

export const FORMATI: Record<string, { mime: string; etichetta: string }> = {
  pdf: { mime: "application/pdf", etichetta: "PDF" },
  png: { mime: "image/png", etichetta: "immagine" }, jpg: { mime: "image/jpeg", etichetta: "immagine" }, jpeg: { mime: "image/jpeg", etichetta: "immagine" },
  webp: { mime: "image/webp", etichetta: "immagine" }, gif: { mime: "image/gif", etichetta: "immagine" },
  doc: { mime: "application/msword", etichetta: "Word" },
  docx: { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", etichetta: "Word" },
  ppt: { mime: "application/vnd.ms-powerpoint", etichetta: "PowerPoint" },
  pptx: { mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation", etichetta: "PowerPoint" },
  xls: { mime: "application/vnd.ms-excel", etichetta: "Excel" },
  xlsx: { mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", etichetta: "Excel" },
  txt: { mime: "text/plain", etichetta: "testo" }, md: { mime: "text/markdown", etichetta: "testo" }, csv: { mime: "text/csv", etichetta: "testo" },
};
export const MIME_CONSENTITI = Array.from(new Set(Object.values(FORMATI).map((f) => f.mime)));
export const ELENCO_FORMATI = "PDF, immagini (PNG, JPG, WebP, GIF), Word, PowerPoint, Excel e file di testo (TXT, MD, CSV)";
export const MAX_FILE_BYTES = 5 * 1024 * 1024;

export const estensione = (nome: string) => (nome.includes(".") ? nome.split(".").pop()!.toLowerCase() : "");
const inizia = (b: Uint8Array, sig: number[], da = 0) => b.length >= da + sig.length && sig.every((x, i) => b[da + i] === x);
const OLE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const OOXML: Record<string, { parte: string; cartella: string }> = {
  docx: { parte: "word/document.xml", cartella: "word/" }, pptx: { parte: "ppt/presentation.xml", cartella: "ppt/" }, xlsx: { parte: "xl/workbook.xml", cartella: "xl/" },
};
const ZIP_VIETATI = /(^|\/)vbaProject\.bin$|\.(exe|dll|bat|cmd|com|scr|msi|ps1|vbs|jar|sh|lnk)$/i;
const MAX_VOCI_ZIP = 5000, MAX_ESPANSO_ZIP = 120 * 1024 * 1024, MAX_PARTE_ZIP = 50 * 1024 * 1024; // MAX_PARTE: la sola parte che viene davvero decompressa (le Edge Functions hanno 256 MB di memoria e 2 s di CPU)

export type Verifica = { ok: true; mime: string } | { ok: false; motivo: string };
const no = (motivo: string): Verifica => ({ ok: false, motivo });
const utf16 = (s: string) => { const o = new Uint8Array(s.length * 2); for (let i = 0; i < s.length; i++) o[i * 2] = s.charCodeAt(i); return o; };
function contiene(b: Uint8Array, ago: Uint8Array): boolean {
  outer: for (let i = 0; i <= b.length - ago.length; i++) { for (let j = 0; j < ago.length; j++) if (b[i + j] !== ago[j]) continue outer; return true; }
  return false;
}
const latin1 = (b: Uint8Array) => { let s = ""; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return s; };
const u32be = (b: Uint8Array, o: number) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;

function verificaZip(e: string, b: Uint8Array, incoerente: Verifica): Verifica {
  const att = OOXML[e];
  if (!inizia(b, [0x50, 0x4b, 0x03, 0x04])) return incoerente;
  let voci = 0, espanso = 0, vietato = "", traversal = false, parteTroppoGrande = false;
  try {
    const trovati = unzipSync(b, {
      filter: (f) => {
        voci++; espanso += f.originalSize;
        if (ZIP_VIETATI.test(f.name)) vietato = f.name;
        if (f.name.startsWith("/") || f.name.split("/").includes("..")) traversal = true;
        const serve = f.name === att.parte || f.name === "[Content_Types].xml";
        if (serve && f.originalSize > MAX_PARTE_ZIP) { parteTroppoGrande = true; return false; } // bomba: non si decomprime nemmeno
        return serve;
      },
    });
    if (parteTroppoGrande) return no("Il file, una volta aperto, occuperebbe troppo spazio.");
    if (voci > MAX_VOCI_ZIP) return no("Il file contiene troppi elementi interni.");
    if (espanso > MAX_ESPANSO_ZIP) return no("Il file, una volta aperto, occuperebbe troppo spazio.");
    if (traversal) return no("Il file contiene percorsi interni non validi.");
    if (vietato) return no(`Il documento contiene componenti non consentiti (${vietato.split("/").pop()}): macro o eseguibili.`);
    const ct = trovati["[Content_Types].xml"], parte = trovati[att.parte];
    if (!ct || !parte || parte.length === 0) return incoerente;
    // il Content_Types deve dichiarare il tipo giusto: un docx non puo' essere un xlsx rinominato
    const tipo = new TextDecoder().decode(ct);
    if (!tipo.includes("/" + att.parte) && !tipo.includes(att.cartella)) return incoerente;
    return { ok: true, mime: FORMATI[e].mime };
  } catch { return incoerente; }
}

export function verificaBytes(nome: string, b: Uint8Array): Verifica {
  const e = estensione(nome);
  if (!FORMATI[e]) return no(`Formato non consentito (.${e || "?"}). Sono ammessi: ${ELENCO_FORMATI}.`);
  if (b.length === 0) return no("Il file è vuoto.");
  if (b.length > MAX_FILE_BYTES) return no("Il file supera il limite di 5 MB.");
  const incoerente = no(`Il contenuto di "${nome}" non corrisponde al formato .${e}.`);
  const ok: Verifica = { ok: true, mime: FORMATI[e].mime };

  if (e === "pdf") {
    if (!inizia(b, [0x25, 0x50, 0x44, 0x46, 0x2d])) return incoerente;
    const coda = latin1(b.subarray(Math.max(0, b.length - 2048)));
    if (!coda.includes("%%EOF")) return no("Il PDF è incompleto o danneggiato.");
    const testo = latin1(b);
    if (!/\/Type\s*\/Catalog|\/Pages/.test(testo) && !testo.includes("/ObjStm")) return incoerente;
    if (/\/Launch\b|\/EmbeddedFile\b|\/JavaScript\b|\/JS\s*[(<]/.test(testo)) return no("Il PDF contiene script o file incorporati: non consentito.");
    return ok;
  }
  if (e === "png") {
    if (!inizia(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) || u32be(b, 8) !== 13 || !inizia(b, [0x49, 0x48, 0x44, 0x52], 12)) return incoerente;
    const w = u32be(b, 16), h = u32be(b, 20);
    if (!w || !h || w * h > 100_000_000) return no("Le dimensioni dell'immagine non sono valide.");
    if (!contiene(b.subarray(Math.max(0, b.length - 16)), new Uint8Array([0x49, 0x45, 0x4e, 0x44]))) return no("L'immagine PNG è incompleta.");
    return ok;
  }
  if (e === "jpg" || e === "jpeg") {
    if (!inizia(b, [0xff, 0xd8, 0xff])) return incoerente;
    let fine = b.length; while (fine > 2 && b[fine - 1] === 0) fine--;
    if (b[fine - 2] !== 0xff || b[fine - 1] !== 0xd9) return no("L'immagine JPEG è incompleta.");
    return ok;
  }
  if (e === "gif") {
    if (!(inizia(b, [0x47, 0x49, 0x46, 0x38, 0x37, 0x61]) || inizia(b, [0x47, 0x49, 0x46, 0x38, 0x39, 0x61]))) return incoerente;
    return b[b.length - 1] === 0x3b ? ok : no("L'immagine GIF è incompleta.");
  }
  if (e === "webp") {
    if (!inizia(b, [0x52, 0x49, 0x46, 0x46]) || !inizia(b, [0x57, 0x45, 0x42, 0x50], 8)) return incoerente;
    const dich = (b[4] | (b[5] << 8) | (b[6] << 16) | (b[7] << 24)) >>> 0;
    if (dich + 8 > b.length || dich + 8 < b.length - 1) return no("L'immagine WebP è incompleta.");
    const ch = String.fromCharCode(b[12], b[13], b[14], b[15]);
    return ["VP8 ", "VP8L", "VP8X"].includes(ch) ? ok : incoerente;
  }
  if (e === "doc" || e === "ppt" || e === "xls") {
    if (!inizia(b, OLE)) return incoerente;
    // il flusso caratteristico dell'applicazione deve comparire nell'elenco interno (nomi in UTF-16)
    const flusso = e === "doc" ? ["WordDocument"] : e === "ppt" ? ["PowerPoint Document"] : ["Workbook", "Book"];
    if (!flusso.some((s) => contiene(b, utf16(s)))) return incoerente;
    if (contiene(b, utf16("_VBA_PROJECT")) || contiene(b, utf16("VBA"))) return no("Il documento contiene macro: non consentito.");
    return ok;
  }
  if (OOXML[e]) return verificaZip(e, b, incoerente);

  // testo (txt, md, csv): UTF-8 valido su tutto il file, nessun carattere di controllo binario
  for (let i = 0; i < b.length; i++) { const c = b[i]; if (c < 32 && c !== 9 && c !== 10 && c !== 13 && c !== 12) return incoerente; }
  try { new TextDecoder("utf-8", { fatal: true }).decode(b); } catch { return incoerente; }
  return ok;
}

export async function verificaFile(f: File): Promise<Verifica> {
  const e = estensione(f.name);
  if (!FORMATI[e]) return no(`Formato non consentito (.${e || "?"}). Sono ammessi: ${ELENCO_FORMATI}.`);
  return verificaBytes(f.name, new Uint8Array(await f.arrayBuffer()));
}

export const mimeDa = (nome: string) => FORMATI[estensione(nome)]?.mime ?? "application/octet-stream";
