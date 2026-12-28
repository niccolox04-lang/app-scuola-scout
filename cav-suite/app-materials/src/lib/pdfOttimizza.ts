// Ottimizzazione PDF che CONSERVA il testo: nessuna rasterizzazione. Il PDF viene riscritto con struttura compatta
// (object streams, senza metadati superflui). Le immagini incorporate non vengono ricompresse.
// Il risultato e' usato solo se e' piu' piccolo dell'originale e supera la verifica (stesso numero di pagine, testo conservato).
import { PDFDocument } from "pdf-lib";

export type Verificatore = (bytes: Uint8Array) => Promise<{ pagine: number; caratteriTesto: number }>;

export async function riscriviPdf(bytes: Uint8Array): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false, throwOnInvalidObject: false });
  doc.setTitle(""); doc.setAuthor(""); doc.setSubject(""); doc.setKeywords([]); doc.setProducer(""); doc.setCreator("");
  return doc.save({ useObjectStreams: true, addDefaultPage: false });
}

export type EsitoPdf = { bytes: Uint8Array; ottimizzato: boolean; motivo?: string };

export async function ottimizzaPdf(originale: Uint8Array, verifica: Verificatore): Promise<EsitoPdf> {
  let nuovo: Uint8Array;
  try { nuovo = await riscriviPdf(originale); } catch { return { bytes: originale, ottimizzato: false, motivo: "PDF non riscrivibile: conservato l'originale" }; }
  if (nuovo.length >= originale.length * 0.98) return { bytes: originale, ottimizzato: false, motivo: "Nessun risparmio significativo: conservato l'originale" };
  try {
    const [a, b] = await Promise.all([verifica(originale), verifica(nuovo)]);
    if (b.pagine !== a.pagine) return { bytes: originale, ottimizzato: false, motivo: "Verifica fallita (pagine diverse): conservato l'originale" };
    if (a.caratteriTesto > 0 && b.caratteriTesto < a.caratteriTesto * 0.95) return { bytes: originale, ottimizzato: false, motivo: "Verifica fallita (testo ridotto): conservato l'originale" };
  } catch { return { bytes: originale, ottimizzato: false, motivo: "Verifica non riuscita: conservato l'originale" }; }
  return { bytes: nuovo, ottimizzato: true };
}
