// Copia il verificatore canonico (supabase/functions/_shared/formati.ts) in src/lib/formati.ts adattando l'import di fflate.
import { readFileSync, writeFileSync } from "node:fs";
const src = readFileSync(new URL("../../supabase/functions/_shared/formati.ts", import.meta.url), "utf8");
const out = "// COPIA GENERATA da supabase/functions/_shared/formati.ts con `npm run sync:formati`. NON modificare qui.\n" + src.replace('"npm:fflate@0.8.4"', '"fflate"');
if (process.argv.includes("--check")) { const cur = readFileSync(new URL("../src/lib/formati.ts", import.meta.url), "utf8"); if (cur !== out) { console.error("formati.ts non allineato al canonico: esegui npm run sync:formati"); process.exit(1); } console.log("formati.ts allineato"); }
else { writeFileSync(new URL("../src/lib/formati.ts", import.meta.url), out); console.log("formati.ts aggiornato"); }
