// Simulazione del limite di Auth su /verify con le VERE pagine di ingresso delle 4 app e orologio virtuale.
// Modello dal sorgente di Auth (internal/api/apilimiter e middleware.go, ramo principale):
//   secchio per IP con capienza fissa 30, ricarica = limite / 300 al secondo, i rifiuti non consumano, nessun Retry-After.
// Un solo token di verifica valido per utente: una nuova richiesta di ingresso annulla la precedente.
//   node scripts/esegui.mjs scripts/test-limiti-verify.mts
import arena from "../../arena-sito/netlify/edge-functions/gate.ts";
import audio from "../../app-audio/netlify/edge-functions/gate.ts";
import classics from "../../app-classics/netlify/edge-functions/gate.ts";
import materials from "../netlify/edge-functions/gate.ts";

(globalThis as any).Deno = { env: { get: () => "" } };
const pagine: string[] = [];
for (const g of [arena, audio, classics, materials]) pagine.push((await (await g(new Request("https://x/cav-accesso.js"), {}))!.text()).trim());

type Ingresso = { studente: number; app: number; quando: number };
async function simula(ingressi: Ingresso[], ipCondiviso: boolean, limite: number) {
  let ora = 0, seme = 12345;
  const coda: { quando: number; f: () => void }[] = [];
  const caso = { random: () => (seme = (seme * 48271) % 2147483647) / 2147483647, max: Math.max, min: Math.min, ceil: Math.ceil };
  const secchi = new Map<string, { n: number; t: number }>();
  const prendi = (ip: string) => {
    const b = secchi.get(ip) ?? { n: 30, t: ora };
    b.n = Math.min(30, b.n + (ora - b.t) * limite / 300); b.t = ora; secchi.set(ip, b);
    if (b.n < 1) return false;
    b.n--; return true;
  };
  const valido = new Map<number, string>(); // studente -> unico token di verifica ancora buono
  const attese: number[] = [];
  let scaduti = 0, annullati = 0, richieste = 0, scambi = 0, numero = 0;
  for (const x of ingressi) {
    const parti = () => {
      const ip = ipCondiviso ? "scuola" : "casa" + x.studente, inizio = ora, mio = "T" + ++numero;
      const finto = async (url: string, i: RequestInit) => {
        if (url.includes("/auth/v1/verify")) {
          richieste++;
          if (!prendi(ip)) return new Response("{}", { status: 429 });
          return valido.get(x.studente) === JSON.parse(String(i.body)).token_hash ? new Response('{"access_token":"a","refresh_token":"r"}') : new Response("{}", { status: 403 });
        }
        if (new Headers(i.headers).get("authorization")) return new Response('{"ok":true}');
        scambi++; valido.set(x.studente, mio);
        return new Response(`{"token_hash":"${mio}","type":"magiclink"}`);
      };
      const memoria: Record<string, string> = { cav_verifica: "v" };
      let finito = false;
      void new Function("location", "history", "sessionStorage", "localStorage", "fetch", "document", "setTimeout", "Math", "Date", "return " + pagine[x.app])(
        { hash: "#code=c", pathname: "/", search: "", replace: (u: string) => { if (u === "/" && !finito) { finito = true; attese.push(ora - inizio); } } }, { replaceState() {} },
        { getItem: (k: string) => memoria[k] ?? null, setItem: (k: string, v: string) => { memoria[k] = v; }, removeItem: (k: string) => { delete memoria[k]; } },
        { getItem: () => null }, finto,
        { getElementById: (id: string) => id === "h" ? { set hidden(_v: boolean) { scaduti++; } } : { set textContent(v: string) { if (v.startsWith("Questo tentativo")) annullati++; } } },
        (f: () => void, ms: number) => coda.push({ quando: ora + ms / 1000, f }), caso, { now: () => ora * 1000 });
    };
    coda.push({ quando: x.quando, f: parti });
  }
  const respira = () => new Promise((r) => setImmediate(r));
  for (;;) {
    for (let k = 0; k < 4; k++) await respira();
    coda.sort((a, b) => a.quando - b.quando);
    const p = coda.shift();
    if (!p) break;
    ora = p.quando; p.f();
  }
  attese.sort((a, b) => a - b);
  const q = (f: number) => Math.round(attese[Math.min(attese.length - 1, Math.floor(f * attese.length))] ?? 0);
  return { entrati: attese.length, annullati, scaduti: scaduti - annullati, richieste, scambi, mediana: q(0.5), massimo: q(1) };
}

const insieme = (n: number): Ingresso[] => Array.from({ length: n }, (_, i) => ({ studente: i, app: 0, quando: 0 }));
const distribuiti = (n: number): Ingresso[] => Array.from({ length: n }, (_, i) => ({ studente: i, app: 0, quando: i * 300 / n }));
const quattroApp = (n: number): Ingresso[] => Array.from({ length: n }, (_, i) => ({ studente: i, app: i % 4, quando: 0 }));
// ognuno apre tutte e quattro le app, una ogni 5 minuti (lezione di 20 minuti)
const tutteLeApp = (n: number): Ingresso[] => Array.from({ length: 4 * n }, (_, i) => ({ studente: i % n, app: Math.floor(i / n), quando: Math.floor(i / n) * 300 + (i % n) * 60 / n }));

let ok = 0, ko = 0;
console.log("scenario | studenti | rete | limite/5min | ingressi riusciti | scaduti | annullati | richieste /verify | attesa mediana s | attesa massima s");
for (const [nome, genera] of [["insieme", insieme], ["distribuiti in 5 min", distribuiti], ["insieme su 4 app", quattroApp], ["ognuno le 4 app", tutteLeApp]] as const) {
  for (const condiviso of [false, true]) for (const limite of condiviso ? [30, 150] : [30]) for (const n of [30, 60, 100]) {
    const ingressi = genera(n), e = await simula(ingressi, condiviso, limite);
    console.log(`${nome} | ${n} | ${condiviso ? "IP scuola" : "IP propri"} | ${limite} | ${e.entrati}/${ingressi.length} | ${e.scaduti} | ${e.annullati} | ${e.richieste} | ${e.mediana} | ${e.massimo}`);
    // ogni tentativo finisce (entra o riceve un messaggio), un solo scambio del codice, niente raffiche
    let bene = e.entrati + e.scaduti + e.annullati === ingressi.length && e.scambi === ingressi.length && e.richieste <= 20 * ingressi.length;
    // dove il limite lo consente non deve restare fuori nessuno
    if (!condiviso || limite === 150) bene &&= e.entrati === ingressi.length;
    if (condiviso && limite === 30 && nome !== "ognuno le 4 app") bene &&= e.entrati >= Math.min(ingressi.length, 75);
    bene ? ok++ : ko++;
    if (!bene) console.log("  ^ FUORI DALLE ATTESE");
  }
}
console.log(`\n${ok} scenari come previsto, ${ko} no.`);
process.exit(ko ? 1 : 0);
