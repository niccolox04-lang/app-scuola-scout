// OCR separato e sostituibile. Immagini: Tesseract.js (modelli scaricati a runtime). PDF: solo testo incorporato.
export async function ocrImage(file: File, lang: "grc" | "lat", onProgress?: (p: number) => void) {
  const T = await import("tesseract.js");
  const r = await T.recognize(file, lang === "grc" ? "grc" : "lat", { logger: (m: { progress: number }) => onProgress?.(m.progress) });
  return { text: r.data.text.trim(), confidence: r.data.confidence };
}
export async function pdfText(file: File) {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  let out = "";
  for (let i = 1; i <= Math.min(doc.numPages, 5); i++) {
    const c = await (await doc.getPage(i)).getTextContent();
    out += c.items.map((x) => ("str" in x ? x.str : "")).join(" ") + "\n";
  }
  return out.trim();
}
// Pagine di un PDF (scansione) rese come immagini, per la lettura con AI o con OCR.
export async function pdfImages(file: File, maxPages = 3): Promise<Blob[]> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise, out: Blob[] = [];
  for (let i = 1; i <= Math.min(doc.numPages, maxPages); i++) {
    const page = await doc.getPage(i), vp = page.getViewport({ scale: 1.6 }), cv = document.createElement("canvas");
    cv.width = vp.width; cv.height = vp.height;
    await page.render({ canvasContext: cv.getContext("2d")!, viewport: vp }).promise;
    out.push(await new Promise<Blob>((r) => cv.toBlob((b) => r(b!), "image/jpeg", 0.85)));
  }
  return out;
}
