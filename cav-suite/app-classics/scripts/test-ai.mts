// Test reale dei provider AI con le TUE chiavi. Uso (nella cartella del progetto):
//   node --experimental-strip-types scripts/test-ai.mts
// Legge il file .env, prova ogni provider/modello con una richiesta minima e stampa l'esito e il motivo. Non mostra mai le chiavi.
import { readFileSync, existsSync } from "node:fs";
import { loadProviders } from "../netlify/lib/router.ts";

const env: Record<string, string> = {};
if (existsSync(".env")) for (const line of readFileSync(".env", "utf8").split(/\r?\n/)) {
  const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line); if (m && !line.trim().startsWith("#")) env[m[1]] = m[2];
}
const WHY: Record<number, string> = {
  400: "richiesta rifiutata dal provider (modello o parametri non accettati)",
  401: "chiave non valida o scaduta",
  402: "crediti esauriti o pagamento richiesto",
  403: "chiave senza permesso per questo modello o accesso bloccato",
  404: "modello non esiste più o nome sbagliato",
  413: "richiesta troppo grande",
  422: "parametri non validi per questo modello",
  429: "limite di richieste o quota giornaliera esaurita",
};
const mask = (s: string, keys: string[]) => keys.reduce((x, k) => (k ? x.split(k).join("****") : x), s);

const provs = loadProviders(env);
if (!provs.length) { console.log("Nessun provider con chiave trovato nel .env."); process.exit(0); }
const rows: string[] = [];
for (const p of provs) {
  const key = p.keys[0] ?? "";
  for (const model of [...new Set([...p.deep, ...p.fast])]) {
    const t0 = Date.now();
    let line: string;
    try {
      const r = await fetch(p.url, { method: "POST", signal: AbortSignal.timeout(15000), headers: { "Content-Type": "application/json", ...(key ? { Authorization: `Bearer ${key}` } : {}) },
        body: JSON.stringify({ model, messages: [{ role: "user", content: "Rispondi solo con: ok" }], max_tokens: 8, temperature: 0 }) });
      const ms = Date.now() - t0;
      if (r.ok) {
        const j: any = await r.json().catch(() => null);
        line = `OK      ${p.id.padEnd(11)} ${model.padEnd(40)} ${ms} ms`;
        if (!j?.choices?.[0]?.message) line = `ANOMALO ${p.id.padEnd(11)} ${model.padEnd(40)} risposta senza testo`;
      } else {
        const body = mask((await r.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 160), p.keys);
        line = `ERRORE  ${p.id.padEnd(11)} ${model.padEnd(40)} HTTP ${r.status}: ${WHY[r.status] ?? "errore del provider"}${body ? `\n          dettaglio: ${body}` : ""}`;
      }
    } catch (e) {
      line = `ERRORE  ${p.id.padEnd(11)} ${model.padEnd(40)} rete/timeout: ${(e as Error).name}`;
    }
    rows.push(line); console.log(line);
  }
}
console.log(`\nFatto: ${rows.filter((r) => r.startsWith("OK")).length} OK, ${rows.filter((r) => !r.startsWith("OK")).length} da sistemare.`);
console.log("Per i modelli in ERRORE con HTTP 404 cambia il nome in .env con <PROVIDER>_MODELS / <PROVIDER>_FAST_MODELS.");
