// Preparazione dei file prima del caricamento (tutto nel browser).
// - Controllo formato e contenuto reale (formati.ts).
// - Immagini: ridimensionate a max 1600 px, orientamento EXIF applicato, convertite in WebP solo se il risultato e' migliore.
// - PDF: ottimizzati SENZA rasterizzare (il testo resta selezionabile e cercabile); se resta sopra il limite viene rifiutato.
// - Word/PowerPoint/Excel/testo: mai modificati.
import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { estensione, verificaFile, mimeDa } from "./formati";
import { ottimizzaPdf } from "./pdfOttimizza";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export const MAX_FILE_BYTES = 5 * 1024 * 1024; // uguale al limite del bucket sul database
export const MAX_INGRESSO_BYTES = 40 * 1024 * 1024; // oltre questo il browser non riesce a lavorare il file
const LATO_MAX = 1600;
const PICCOLA = 200 * 1024;

export type Esito = { file: File; originale: number; finale: number; compresso: boolean; nota: string };
export type Spazio = { usato_utente: number; quota_utente: number; usato_totale: number; tetto_totale: number; max_file: number };
export const mb = (n: number) => (n / 1024 / 1024).toFixed(n < 1024 * 1024 ? 2 : 1) + " MB";

const canvasBlob = (c: HTMLCanvasElement, tipo: string, q: number) => new Promise<Blob | null>((ok) => c.toBlob(ok, tipo, q));

async function comprimiImmagine(f: File): Promise<{ file: File; nota: string }> {
  const e = estensione(f.name);
  if (e === "gif") return { file: f, nota: "GIF non modificata" };
  const bmp = await createImageBitmap(f, { imageOrientation: "from-image" });
  const grande = Math.max(bmp.width, bmp.height) > LATO_MAX;
  if (!grande && f.size <= PICCOLA) { bmp.close(); return { file: f, nota: "Già leggera: non modificata" };
  }
  const k = Math.min(1, LATO_MAX / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  // qualita' 0.82: abbastanza per leggere appunti, formule e pagine fotografate
  const b = await canvasBlob(c, "image/webp", 0.82);
  if (!b || b.size >= f.size * 0.95) return { file: f, nota: "Già ottimizzata: non modificata" };
  return { file: new File([b], f.name.replace(/\.[^.]+$/, "") + ".webp", { type: "image/webp" }), nota: "Ridimensionata e convertita in WebP" };
}

async function verificaPdf(bytes: Uint8Array) {
  const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise;
  let caratteri = 0;
  for (let i = 1; i <= Math.min(doc.numPages, 5); i++) {
    const t = await (await doc.getPage(i)).getTextContent();
    caratteri += t.items.reduce((s, x) => s + (("str" in x ? x.str : "") as string).length, 0);
  }
  const pagine = doc.numPages; await doc.destroy();
  return { pagine, caratteriTesto: caratteri };
}

export async function preparaFile(f: File, avanzamento: (s: string) => void = () => {}): Promise<Esito> {
  const originale = f.size, e = estensione(f.name);
  const v = await verificaFile(f);
  if (v.ok === false) throw new Error((v as { motivo: string }).motivo);
  if (originale > MAX_INGRESSO_BYTES) throw new Error(`"${f.name}" pesa ${mb(originale)}: il browser non riesce a elaborare file sopra ${mb(MAX_INGRESSO_BYTES)}.`);
  let out = f, nota = "Non modificato";
  if (["png", "jpg", "jpeg", "webp", "gif"].includes(e)) {
    avanzamento(`Compressione di ${f.name}…`);
    try { ({ file: out, nota } = await comprimiImmagine(f)); } catch { out = f; nota = "Compressione non riuscita: file originale"; }
  } else if (e === "pdf" && originale > 300 * 1024) {
    avanzamento(`Ottimizzazione di ${f.name}…`);
    const r = await ottimizzaPdf(new Uint8Array(await f.arrayBuffer()), verificaPdf);
    nota = r.ottimizzato ? "PDF ottimizzato (testo conservato)" : r.motivo ?? "Non modificato";
    if (r.ottimizzato) out = new File([r.bytes as BlobPart], f.name, { type: "application/pdf" });
  }
  if (out.size > MAX_FILE_BYTES) {
    const consiglio = e === "pdf"
      ? "Riducilo prima di caricarlo: esporta di nuovo il PDF con qualità “web/ridotta”, riduci la risoluzione delle immagini, oppure dividilo in più parti."
      : ["doc", "docx", "ppt", "pptx", "xls", "xlsx"].includes(e) ? "Riduci o comprimi le immagini incluse nel documento, oppure dividilo in più file."
      : "Riducilo o dividilo in più file.";
    throw new Error(`"${f.name}" pesa ${mb(out.size)} anche dopo l'ottimizzazione e il limite è ${mb(MAX_FILE_BYTES)} per file. ${consiglio}`);
  }
  return { file: out, originale, finale: out.size, compresso: out !== f, nota };
}

// Anteprima per l'utente PRIMA dell'upload: formato e dimensione grezza (la compressione vera avviene al caricamento)
export function controlloRapido(f: File): string | null {
  const e = estensione(f.name);
  if (!mimeDa(f.name) || mimeDa(f.name) === "application/octet-stream") return `Formato non consentito (.${e || "?"})`;
  if (f.size > MAX_INGRESSO_BYTES) return `Troppo grande (${mb(f.size)}, massimo ${mb(MAX_INGRESSO_BYTES)} prima della compressione)`;
  return null;
}
