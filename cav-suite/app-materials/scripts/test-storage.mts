// Test UNITARI (nessun backend, nessuna rete) dell'ottimizzazione PDF che conserva il testo. I controlli sui formati sono in test-server.mts.
// Esecuzione: npm run test:storage
import { PDFDocument, StandardFonts } from "pdf-lib";
import { strToU8 } from "fflate";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { ottimizzaPdf } from "../src/lib/pdfOttimizza.ts";

let ok = 0, ko = 0;
const t = (nome: string, cond: boolean, extra = "") => { cond ? ok++ : ko++; console.log((cond ? "PASS " : "FAIL ") + nome + (extra ? " — " + extra : "")); };

// --- ottimizzazione PDF che conserva il testo
async function verifica(bytes: Uint8Array) {
  const doc = await pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: true }).promise;
  let c = 0;
  for (let i = 1; i <= doc.numPages; i++) { const tc = await (await doc.getPage(i)).getTextContent(); c += tc.items.reduce((s: number, x: any) => s + (x.str?.length ?? 0), 0); }
  return { pagine: doc.numPages, caratteriTesto: c };
}
async function creaPdf(pagine: number, compatto: boolean) {
  const d = await PDFDocument.create(); const f = await d.embedFont(StandardFonts.Helvetica);
  d.setTitle("Titolo molto lungo ".repeat(40)); d.setAuthor("Autore");
  for (let i = 0; i < pagine; i++) { const p = d.addPage(); for (let r = 0; r < 40; r++) p.drawText(`Pagina ${i + 1} riga ${r}: Gallia est omnis divisa in partes tres`, { x: 30, y: 800 - r * 18, size: 10, font: f }); }
  return d.save({ useObjectStreams: compatto });
}
const grande = await creaPdf(30, false);
const r1 = await ottimizzaPdf(grande, verifica);
const v1 = await verifica(r1.bytes), v0 = await verifica(grande);
t("PDF con testo: ottimizzato e piu' piccolo", r1.ottimizzato && r1.bytes.length < grande.length, `${grande.length} -> ${r1.bytes.length} byte`);
t("PDF ottimizzato: stesse pagine e testo conservato", v1.pagine === v0.pagine && v1.caratteriTesto >= v0.caratteriTesto * 0.95, `${v1.caratteriTesto}/${v0.caratteriTesto} caratteri`);
t("PDF ottimizzato non rasterizzato (resta testo selezionabile)", v1.caratteriTesto > 0);
const r2 = await ottimizzaPdf(r1.bytes, verifica);
t("PDF già ottimizzato (seconda passata): conservato l'originale", !r2.ottimizzato && r2.bytes === r1.bytes, r2.motivo ?? "");
const r3 = await ottimizzaPdf(strToU8("%PDF-1.4 rotto"), verifica);
t("PDF corrotto: conservato l'originale, nessun crash", !r3.ottimizzato);
const r4 = await ottimizzaPdf(grande, async (b) => (b === grande ? { pagine: 30, caratteriTesto: 1000 } : { pagine: 30, caratteriTesto: 10 }));
t("Verifica testo fallita: conservato l'originale", !r4.ottimizzato);

console.log(`\n${ok} superati, ${ko} falliti`);
process.exit(ko ? 1 : 0);
