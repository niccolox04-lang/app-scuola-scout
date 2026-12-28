// Lettura di qualsiasi file: testo, HTML, Word/ODT, PDF (anche scansionato), immagini (AI con visione, ripiego OCR).
import { askAI } from "./ai";
import { ocrImage, pdfImages, pdfText } from "./ocr";
export type Ingest = { text: string; note: string };
const LN = { grc: "greco antico", lat: "latino" } as const;
const MAX = 12000;

async function toDataUrl(blob: Blob, max = 1400): Promise<string> {
  const bmp = await createImageBitmap(blob), k = Math.min(1, max / Math.max(bmp.width, bmp.height)), cv = document.createElement("canvas");
  cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
  cv.getContext("2d")!.drawImage(bmp, 0, 0, cv.width, cv.height);
  return cv.toDataURL("image/jpeg", 0.82);
}
// Prima l'AI con visione (migliore sul greco politonico); se non disponibile, OCR Tesseract.
async function readImage(blob: Blob, lang: "grc" | "lat"): Promise<Ingest> {
  try {
    const url = await toDataUrl(blob);
    const r = await askAI([{ role: "user", content: [{ type: "text", text: `Trascrivi fedelmente tutto il testo visibile nell'immagine (${LN[lang]}). Rispetta accenti, spiriti e punteggiatura. Se una parola è illeggibile o incerta scrivila come meglio puoi seguita da [?]. Restituisci SOLO la trascrizione, senza commenti né traduzione.` }, { type: "image_url", image_url: { url } }] }], "deep");
    if (r.ok && r.text.trim().length > 3) return { text: r.text.trim(), note: `Letta con AI a visione (${r.provider}). Controlla le parole segnate [?] prima di procedere.` };
  } catch { /* si ripiega sull'OCR */ }
  const o = await ocrImage(new File([blob], "img.jpg", { type: blob.type }), lang);
  return { text: o.text, note: `Letta con OCR (confidenza ${Math.round(o.confidence)}%): il greco politonico può contenere errori, controlla il testo.` };
}

async function zipEntry(buf: ArrayBuffer, names: string[]): Promise<string | null> {
  const v = new DataView(buf), u8 = new Uint8Array(buf);
  let e = u8.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) return null;
  let n = v.getUint16(e + 10, true), p = v.getUint32(e + 16, true);
  for (; n > 0; n--) {
    const method = v.getUint16(p + 10, true), cs = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), el = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), off = v.getUint32(p + 42, true);
    if (names.includes(new TextDecoder().decode(u8.slice(p + 46, p + 46 + nl)))) {
      const s = off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true), data = u8.slice(s, s + cs);
      if (method === 0) return new TextDecoder().decode(data);
      return await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
    }
    p += 46 + nl + el + cl;
  }
  return null;
}
const unxml = (x: string) => x.replace(/<w:tab\/>/g, "\t").replace(/<\/(w:p|text:p|text:h)>/g, "\n").replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

export async function ingestFile(f: File, lang: "grc" | "lat", status?: (m: string) => void): Promise<Ingest> {
  const ext = (f.name.split(".").pop() || "").toLowerCase(), say = (m: string) => status?.(m);
  const cut = (r: Ingest): Ingest => ({ ...r, text: r.text.trim().slice(0, MAX) });
  if (f.size > 25 * 1024 * 1024) throw new Error("File troppo grande (massimo 25 MB).");
  if (f.type.startsWith("image/") || ["png", "jpg", "jpeg", "webp", "gif", "bmp"].includes(ext)) { say("Lettura dell'immagine…"); return cut(await readImage(f, lang)); }
  if (ext === "pdf" || f.type === "application/pdf") {
    say("Lettura del PDF…"); const t = await pdfText(f);
    if (t.length > 40) return cut({ text: t, note: "Testo estratto dal PDF (prime 5 pagine)." });
    say("PDF scansionato: lettura delle pagine…"); const pages = await pdfImages(f, 3), out: string[] = [];
    for (let i = 0; i < pages.length; i++) { say(`Lettura pagina ${i + 1}/${pages.length}…`); out.push((await readImage(pages[i], lang)).text); }
    return cut({ text: out.join("\n\n"), note: `PDF scansionato: lette ${pages.length} pagine con AI/OCR. Controlla il testo.` });
  }
  if (ext === "docx" || ext === "odt") {
    say("Lettura del documento…"); const x = await zipEntry(await f.arrayBuffer(), ext === "docx" ? ["word/document.xml"] : ["content.xml"]);
    if (!x) throw new Error("Documento non leggibile.");
    return cut({ text: unxml(x), note: `Testo estratto dal file ${ext.toUpperCase()}.` });
  }
  const raw = await f.text();
  if (raw.includes("\u0000") || (raw.match(/\uFFFD/g)?.length ?? 0) > raw.length / 20) throw new Error(`Formato «${ext || f.type || "sconosciuto"}» non supportato. Usa testo, PDF, Word (docx/odt) o un'immagine.`);
  const text = ["html", "htm"].includes(ext) || f.type === "text/html" ? (new DOMParser().parseFromString(raw, "text/html").body.textContent ?? "") : raw;
  return cut({ text, note: "Testo letto dal file." });
}
