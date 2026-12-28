// Hub: esegue il vero hub/hub.js con pagina e Supabase simulati (nessun browser, nessuna rete).
//   node scripts/test-hub.mjs      (dalla cartella app-materials)
import { readFileSync } from "node:fs";
import vm from "node:vm";

const SORGENTE = readFileSync(new URL("../../hub/hub.js", import.meta.url), "utf8");
let ok = 0, ko = 0;
const t = (n, c, x = "") => { c ? ok++ : ko++; console.log((c ? "PASS " : "FAIL ") + n + (x ? " — " + x : "")); };

async function hub({ search = "", hash = "", sessione = true, stato = "attivo", codice = { data: "c0d1ce", error: null, status: 200 } }) {
  const elementi = new Map();
  const finto = () => {
    const base = { textContent: "", innerHTML: "", value: "", className: "", dataset: {}, style: { setProperty() {} }, offsetWidth: 1,
      addEventListener() {}, setAttribute() {}, focus() {}, aperto: false };
    base.classList = { add: (c) => { if (c === "on") base.aperto = true; }, remove() {}, toggle() {}, contains: () => true };
    return new Proxy(base, { get: (o, k) => k in o ? o[k] : k === "querySelector" ? () => finto() : k === "querySelectorAll" ? () => [] : typeof k === "string" ? () => undefined : undefined });
  };
  const el = (s) => elementi.get(s) ?? (elementi.set(s, finto()), elementi.get(s));
  const chiamate = [];
  const catena = (nome) => {
    const dati = nome === "mio_profilo" ? { nome: "Ada", cognome: "X", anno: 3, sezione: "A" } : null;
    const q = new Proxy({}, { get: (_, k) => k === "then" ? (ris) => ris({ data: dati, error: null }) : () => q });
    return q;
  };
  const sb = {
    auth: {
      getSession: async () => ({ data: { session: sessione ? { user: { id: "u", email: "a@lcavour.it", user_metadata: {} }, access_token: "tok" } : null } }),
      signOut: async () => { chiamate.push(["signOut"]); }, onAuthStateChange() {},
    },
    from: (n) => { chiamate.push(["from", n]); return catena(n); },
    rpc: (n, a) => {
      chiamate.push(["rpc", n, a]);
      const r = n === "stato_accesso" ? { data: stato, error: null } : n === "passaggio_richiedi" ? codice : { data: null, error: null };
      const p = Promise.resolve(r); p.abortSignal = () => p; return p;
    },
  };
  const andate = [], storia = [];
  const location = { search, hash, pathname: "/", origin: "https://cav-hub.netlify.app", reload() {}, replace: (u) => andate.push(u) };
  Object.defineProperty(location, "href", { set: (u) => andate.push(u), get: () => "https://cav-hub.netlify.app/" + search });
  const memoria = { getItem: () => null, setItem() {}, removeItem() {} };
  const document = { querySelector: el, querySelectorAll: () => [], getElementById: (i) => el("#" + i), createElement: finto, addEventListener() {}, documentElement: finto(), body: finto(), hidden: false };
  const ctx = {
    document, location, history: { replaceState: (_a, _b, u) => storia.push(u) }, localStorage: memoria, sessionStorage: memoria, navigator: {},
    URLSearchParams, AbortController, setTimeout, clearTimeout, setInterval: () => 0, clearInterval() {}, console, fetch: async () => { throw new Error("rete"); },
    addEventListener() {}, removeEventListener() {}, scrollTo() {}, requestAnimationFrame: () => 0, matchMedia: () => ({ matches: true, addEventListener() {} }),
    IntersectionObserver: class { observe() {} unobserve() {} disconnect() {} }, MutationObserver: class { observe() {} disconnect() {} },
    supabase: { createClient: () => sb },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(SORGENTE, ctx, { filename: "hub.js" });
  await new Promise((r) => setTimeout(r, 1500));
  const chieste = chiamate.filter((c) => c[1] === "passaggio_richiedi");
  return { andate, storia, chiamate, chieste, aperte: (s) => el(s).aperto, testo: (s) => String(el(s).textContent) + String(el(s).innerHTML) };
}

const H = "ab".repeat(32);
let x = await hub({ search: `?app=arena&sfida=${H}` });
t("con l'impronta dell'app: chiede il codice per quell'app e quell'impronta", x.chieste.length === 1 && x.chieste[0][2].p_app === "arena" && x.chieste[0][2].p_sfida === H);
t("porta all'app con il codice dopo il #", x.andate.length === 1 && /^https:\/\/[^/]+\/#code=c0d1ce$/.test(x.andate[0]), x.andate.join());
t("l'impronta sparisce dall'indirizzo (tornando indietro non riparte)", x.storia.length === 1 && !x.storia[0].includes("sfida"));
x = await hub({ search: "?app=audio" });
t("senza impronta: nessun codice, si va sull'app che la crea", x.chieste.length === 0 && x.andate.length === 1 && /cav-audio[^/]*\/$/.test(x.andate[0]), x.andate.join());
x = await hub({ search: "?app=arena&sfida=<script>" });
t("impronta malformata: ignorata", x.chieste.length === 0 && !x.andate.join().includes("script"));
x = await hub({ search: `?app=sconosciuta&sfida=${H}` });
t("app non prevista: nessun codice e nessuna destinazione", x.chieste.length === 0 && x.andate.length === 0);
x = await hub({ search: `?app=arena&sfida=${H}`, stato: "sospeso" });
t("sospeso: nessun profilo letto, nessun codice, avviso di sospensione", x.chieste.length === 0 && x.andate.length === 0 && !x.chiamate.some((c) => c[0] === "from") && x.testo("#dash").includes("Account sospeso"));
x = await hub({ search: `?app=arena&sfida=${H}`, stato: "revocato" });
t("accesso revocato: esce, nessun codice", x.chieste.length === 0 && x.andate.length === 0 && x.chiamate.some((c) => c[0] === "signOut"));
x = await hub({ search: `?app=arena&sfida=${H}`, codice: { data: null, error: { code: "PT429" }, status: 429 } });
t("limite superato: messaggio, nessuna navigazione", x.andate.length === 0 && x.testo("#passTitolo").includes("Troppe richieste"));
x = await hub({ search: `?app=arena&sfida=${H}`, codice: { data: null, error: { code: "42501" }, status: 403 } });
t("non autorizzato: messaggio, nessuna navigazione", x.andate.length === 0 && x.testo("#passTitolo").includes("Manca un passaggio"));

// ---------- arrivo da un link di mail
x = await hub({ hash: "#error=access_denied&error_code=otp_expired&error_description=x", sessione: false });
t("link scaduto o gia' usato: messaggio chiaro e indirizzo ripulito", x.testo("#mLogin").includes("scaduto") && x.storia.includes("/"));
x = await hub({ hash: "#access_token=a&type=invite" });
t("invito accettato: chiede di scegliere la password", x.aperte("#modPass") === true);
x = await hub({ hash: "#access_token=a&type=signup" });
t("conferma registrazione: nessuna richiesta di password", !x.aperte("#modPass"));

// ---------- login in coda ed errori mail (gli eventi del modulo vengono eseguiti davvero)
async function modulo({ login = [], registra = { error: null }, rinvia = { error: null } }) {
  const gestori = {}, elementi = new Map(), attese = [], chiamate = [];
  const finto = (nome) => {
    const o = { textContent: "", innerHTML: "", value: "", className: "", dataset: {}, style: { setProperty() {} }, offsetWidth: 1, checked: true, nascosto: true,
      addEventListener: (ev, f) => { gestori[nome + " " + ev] = f; }, setAttribute() {}, focus() {}, querySelector: () => finto(nome + " figlio") };
    o.classList = { add: (c) => { if (c === "nascosto") o.nascosto = true; }, remove: (c) => { if (c === "nascosto") o.nascosto = false; }, toggle() {}, contains: () => true };
    return o;
  };
  const el = (s) => elementi.get(s) ?? (elementi.set(s, finto(s)), elementi.get(s));
  const sb = {
    auth: {
      getSession: async () => ({ data: { session: null } }), onAuthStateChange() {}, signOut: async () => {},
      signInWithPassword: async () => { chiamate.push("login"); return login.length > 1 ? login.shift() : login[0]; },
      signUp: async (a) => { chiamate.push("signup " + a.email + " " + JSON.stringify(a.options?.data?.consents?.map((c) => c.version))); return registra; }, resend: async (a) => { chiamate.push("rinvia " + a.type + " " + a.email); return rinvia; },
      resetPasswordForEmail: async () => ({ error: null }),
    },
    rpc: async () => ({ data: null, error: null }),
  };
  const ctx = {
    document: { querySelector: el, querySelectorAll: () => [], getElementById: (i) => el("#" + i), createElement: () => finto("nuovo"), addEventListener() {}, documentElement: finto("html"), body: finto("body") },
    location: { search: "", hash: "", pathname: "/", replace() {} }, history: { replaceState() {} }, localStorage: { getItem: () => null, setItem() {} }, console,
    URLSearchParams, setTimeout: (f, ms) => { attese.push(ms); queueMicrotask(f); return 0; }, clearTimeout() {}, addEventListener() {}, removeEventListener() {}, scrollTo() {}, supabase: { createClient: () => sb },
    innerHeight: 800, innerWidth: 400, scrollY: 0, setInterval: () => 0, clearInterval() {}, requestAnimationFrame: () => 0, navigator: {}, sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    matchMedia: () => ({ matches: true, addEventListener() {} }), IntersectionObserver: class { observe() {} unobserve() {} disconnect() {} }, MutationObserver: class { observe() {} disconnect() {} }, AbortController, fetch: async () => { throw new Error("rete"); },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(SORGENTE, ctx, { filename: "hub.js" });
  await new Promise((r) => setImmediate(r));
  const evento = async (chi, ev) => { await gestori[chi + " " + ev]({ preventDefault() {} }); await new Promise((r) => setImmediate(r)); };
  el("#rNome").value = "Giulia"; el("#rCognome").value = "Rossi"; el("#lMail").value = el("#rMail").value = "a@lcavour.it"; el("#lPass").value = el("#rPass").value = el("#rPass2").value = "password-di-prova-123";
  return { el, evento, attese, chiamate };
}
const LIMITE = { error: { status: 429, code: "over_request_rate_limit", message: "Request rate limit reached" } };
let m = await modulo({ login: [LIMITE, LIMITE, { error: null }] });
await m.evento("#formLogin", "submit");
t("login con 429: aspetta con attese crescenti e riprova da solo", m.chiamate.filter((c) => c === "login").length === 3 && m.attese.length === 2 && m.attese[0] >= 4000 && m.attese[1] >= 7000);
m = await modulo({ login: [LIMITE] });
await m.evento("#formLogin", "submit");
t("login sempre 429: si ferma dopo 7 tentativi con un messaggio", m.chiamate.length === 7 && m.el("#mLogin").textContent.includes("Troppi accessi"));
m = await modulo({ login: [{ error: { status: 400, message: "Invalid login credentials" } }] });
await m.evento("#formLogin", "submit");
t("password errata: un solo tentativo", m.chiamate.length === 1 && m.el("#mLogin").textContent.includes("non corrette") && m.el("#rinviaLogin").nascosto === true);
m = await modulo({ login: [{ error: { status: 400, message: "Email not confirmed" } }] });
await m.evento("#formLogin", "submit");
t("mail non confermata: offre un nuovo invio", m.el("#rinviaLogin").nascosto === false);
await m.evento("#rinviaLogin", "click");
t("il nuovo invio chiede la conferma di registrazione per quella mail", m.chiamate.includes("rinvia signup a@lcavour.it") && m.el("#mLogin").textContent.includes("nuovo link"));
for (const [nome, errore, atteso] of [
  ["limite di invio mail", { status: 429, code: "over_email_send_rate_limit", message: "email rate limit exceeded" }, "non possiamo inviare altre mail"],
  ["indirizzo non autorizzato dal servizio mail", { status: 400, code: "email_address_not_authorized", message: "Email address not authorized" }, "Avvisa il gestore"],
  ["invio mail fallito", { status: 500, message: "Error sending confirmation email" }, "Avvisa il gestore"],
  ["429 generico", LIMITE.error, "Troppe richieste"]]) {
  m = await modulo({ registra: { error: errore } });
  await m.evento("#formReg", "submit");
  t("registrazione, " + nome + ": messaggio specifico", m.el("#mReg").textContent.includes(atteso), m.el("#mReg").textContent);
}
m = await modulo({ rinvia: { error: { status: 429, code: "over_email_send_rate_limit", message: "x" } } });
await m.evento("#formReg", "submit");
await m.evento("#rinvia", "click");
t("nuovo invio oltre il limite: lo dice", m.el("#mConferma").textContent.includes("non possiamo inviare"));

// Iscrizione aperta agli studenti; mail esterne fermate gia' dal modulo (il database le rifiuta comunque: trigger cav_solo_dominio)
m = await modulo({ registra: { error: null } });
await m.evento("#formReg", "submit");
t("iscrizione con mail @lcavour.it: inviata con i consensi della versione 2026-12-09", m.chiamate.some((c) => c === 'signup a@lcavour.it ["2026-12-09","2026-12-09","2026-12-09"]'), m.chiamate.join("|"));
m = await modulo({ registra: { error: null } });
m.el("#rMail").value = "studente@example.com";
await m.evento("#formReg", "submit");
t("iscrizione con mail esterna: il modulo non chiama Supabase", !m.chiamate.some((c) => c.startsWith("signup")), m.chiamate.join("|"));
t("mail esterna: messaggio di controllo", m.el("#mReg").textContent.includes("Controlla"), m.el("#mReg").textContent);

m = await modulo({ registra: { error: null } });
m.el("#rNome").value = "  "; m.el("#rCognome").value = "Rossi";
await m.evento("#formReg", "submit");
t("iscrizione senza nome: il modulo non chiama Supabase e lo dice", !m.chiamate.some((c) => c.startsWith("signup")) && /nome e cognome/i.test(m.el("#mReg").textContent), m.el("#mReg").textContent);

console.log(`\n${ok} superati, ${ko} falliti`);
process.exit(ko ? 1 : 0);
