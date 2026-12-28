import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import mammoth from "mammoth";
import DOMPurify from "dompurify";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

// Testo di un PDF (primi caratteri), letto nel browser: il file non esce dal dispositivo
export async function pdfToText(url: string, maxChars = 12000): Promise<string> {
  const doc = await pdfjs.getDocument(url).promise;
  let out = "";
  try {
    for (let i = 1; i <= doc.numPages && out.length < maxChars; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      out += content.items.map((it: any) => it.str).join(" ") + "\n";
    }
  } finally {
    doc.destroy();
  }
  return out.slice(0, maxChars).trim();
}

// Anteprima HTML di un .docx: convertito nel browser e ripulito da DOMPurify
export async function docxToHtml(url: string): Promise<string> {
  const buf = await (await fetch(url)).arrayBuffer();
  const res = await mammoth.convertToHtml({ arrayBuffer: buf });
  return DOMPurify.sanitize(res.value, { USE_PROFILES: { html: true } });
}
