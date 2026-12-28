// Blocco d'accesso. Per ogni richiesta: cookie firmato valido per questa app, poi sessione attiva nel database.
// Le pagine HTML (navigazione) verificano sempre il database. Le risorse statiche (script, stili, immagini)
// non contengono dati: vengono verificate solo sulla firma per non appesantire ogni caricamento.
// In caso di errore del database il blocco nega l'accesso (fail closed). Usa solo la chiave pubblica.
// Senza sessione una pagina riceve solo la paginetta di ingresso, che scambia il codice arrivato dall'Hub
// (il codice sta dopo il # e il server non lo vede) oppure rimanda all'Hub.
import { verifica } from "../lib/cookie.ts";

const APP = "materials";
const HUB = "https://cav-hub.netlify.app";
const SUPA = "https://leiulwaaexzixkiemamq.supabase.co";
const ANON = "sb_publishable_ST9eYkxiX5l8q9v3SOlp4w_4Xqek_aL";

const INGRESSO = `<!doctype html><html lang="it"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Accesso CAV</title><p id="m" role="status">Accesso in corso…</p><p id="h" hidden><a href="${HUB}/?app=${APP}">Torna al sito CAV</a></p><noscript>Serve JavaScript. <a href="${HUB}">Vai al sito CAV</a></noscript><script src="/cav-accesso.js"></script></html>`;

const INGRESSO_JS = `(async () => {
  const hub = '${HUB}';
  const code = new URLSearchParams(location.hash.slice(1)).get('code');
  const hex = (b) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('');
  // Passaggio in corso (solo in questa scheda): serve a riprendere se la pagina viene ricaricata durante l'attesa.
  const lascia = () => sessionStorage.removeItem('cav_attesa');
  let stato = null;
  try { stato = JSON.parse(sessionStorage.getItem('cav_attesa')); } catch { /* illeggibile: si riparte */ }
  if (stato && !(stato.fine > Date.now())) stato = null;

  if (code) {
    history.replaceState(null, '', location.pathname + location.search);
    const verificatore = sessionStorage.getItem('cav_verifica');
    sessionStorage.removeItem('cav_verifica');
    if (!verificatore) { lascia(); return location.replace(hub); } // codice arrivato in un browser che non l'ha chiesto
    stato = { code, verificatore, fine: Date.now() + 9 * 60 * 1000, n: 0 }; // il database concede 10 minuti
    lascia();
  } else if (!stato) {
    lascia();
    // se un passaggio e' gia' riuscito ma il cookie non torna, niente giri a vuoto tra app e Hub
    if (sessionStorage.getItem('cav_passaggio')) return location.replace(hub);
    // Il verificatore resta in questa scheda; all'Hub va solo la sua impronta. Un link copiato altrove non vale nulla.
    const nuovo = hex(crypto.getRandomValues(new Uint8Array(32)));
    sessionStorage.setItem('cav_verifica', nuovo);
    return location.replace(hub + '/?app=${APP}&sfida=' + hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(nuovo))));
  }

  const salva = () => sessionStorage.setItem('cav_attesa', JSON.stringify(stato));
  const avviso = (testo) => { document.getElementById('m').textContent = testo; };
  // niente rinvio automatico: ripartirebbe subito un altro giro
  const fermati = (testo) => { lascia(); avviso(testo); document.getElementById('h').hidden = false; };
  const rinuncia = () => fermati('Troppi accessi in questo momento dalla stessa rete: il tentativo è scaduto. Aspetta qualche minuto, poi torna al sito CAV e riapri l’app.');
  const server = (accesso) => fetch('/.netlify/functions/sessione', { method: 'POST',
    headers: accesso ? { 'Content-Type': 'application/json', Authorization: 'Bearer ' + accesso } : { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: stato.code, verificatore: stato.verificatore }) }).catch(() => null);
  const occupato = (r) => !r || r.status === 429 || r.status >= 500;
  // Coda senza servizio centrale: attese crescenti e sfalsate a caso, Retry-After rispettato, fino alla scadenza.
  const aspetta = async (r) => {
    const base = [8, 15, 30, 45, 60][Math.min(stato.n, 4)];
    const s = Math.max(base * (0.5 + Math.random()), Number(r && r.headers.get('retry-after')) || 0);
    if (Date.now() + s * 1000 >= stato.fine) return false;
    stato.n++; salva();
    avviso('Sei in coda: molti stanno entrando insieme. Riprovo da solo tra circa ' + Math.ceil(s) + ' secondi, lascia aperta questa pagina.');
    await new Promise((ok) => setTimeout(ok, s * 1000));
    avviso('Accesso in corso…');
    return true;
  };
  // Solo a sessione aperta i token passano all'app, che li legge e li cancella subito.
  const consegna = (s) => {
    lascia();
    sessionStorage.setItem('cav_passaggio', JSON.stringify({ access_token: s.access_token, refresh_token: s.refresh_token }));
    location.replace(location.pathname + location.search); // navigazione dall'app stessa: il cookie SameSite=Strict viaggia
  };
  const chiudi = async () => { // chiude l'accesso appena creato, una sola volta
    const s = stato && stato.sessione;
    if (!s) return;
    delete stato.sessione;
    await fetch('${SUPA}/auth/v1/logout?scope=local', { method: 'POST', headers: { apikey: '${ANON}', Authorization: 'Bearer ' + s.access_token } }).catch(() => {});
  };

  try {
    // 1) il codice monouso diventa il token di verifica (il server lo consuma una sola volta)
    if (!stato.token_hash) {
      const r1 = await server();
      if (r1 && r1.status === 429) return fermati('Troppi tentativi non riusciti da questa rete. Aspetta un minuto, poi torna al sito CAV e riapri l’app.');
      if (!r1 || r1.status >= 500) return fermati('Il servizio di accesso non risponde. Torna al sito CAV e riapri l’app tra qualche secondo.');
      if (!r1.ok) throw new Error('codice');
      const d = await r1.json();
      stato.token_hash = d.token_hash; stato.type = d.type; salva();
    }
    // Se in questa app c'e' gia' un accesso dello stesso utente non serve un'altra verifica: lo decide il database.
    if (!stato.sessione) {
      let g = null;
      try { g = JSON.parse(localStorage.getItem('sb-leiulwaaexzixkiemamq-auth-token')); } catch { /* assente */ }
      if (g && g.access_token && g.refresh_token && g.expires_at * 1000 > Date.now() + 120000) {
        const r = await server(g.access_token);
        if (r && r.ok) return consegna(g);
      }
    }
    // 2) verifica fatta dal browser: il limite di Auth conta l'indirizzo di chi entra, non quello del server.
    //    Un 429 non consuma il token.
    while (!stato.sessione) {
      const r2 = await fetch('${SUPA}/auth/v1/verify', { method: 'POST', headers: { apikey: '${ANON}', 'Content-Type': 'application/json' }, body: JSON.stringify({ type: stato.type, token_hash: stato.token_hash }) }).catch(() => null);
      if (occupato(r2)) { if (!(await aspetta(r2))) return rinuncia(); continue; }
      if (!r2.ok) {
        if (stato.n) return fermati('Questo tentativo non è più valido (per esempio se nel frattempo hai aperto un’altra app). Torna al sito CAV e riapri l’app.');
        throw new Error('verifica');
      }
      const s = await r2.json();
      if (!s.access_token) throw new Error('verifica');
      stato.sessione = { access_token: s.access_token, refresh_token: s.refresh_token }; salva();
    }
    // 3) il server apre la sessione dell'app a nome dell'utente appena verificato e imposta il cookie
    for (;;) {
      const r3 = await server(stato.sessione.access_token);
      if (r3 && r3.ok) return consegna(stato.sessione);
      if (!occupato(r3)) throw new Error('sessione');
      if (!(await aspetta(r3))) { await chiudi(); return rinuncia(); }
    }
  } catch { await chiudi(); lascia(); location.replace(hub); }
})();`;

export default async (request: Request, _context: unknown) => {
  const percorso = new URL(request.url).pathname;
  // Le funzioni (scambio e revoca di sessione) non sono bloccate: verificano loro.
  if (percorso.startsWith("/.netlify/")) return;
  if (percorso === "/cav-accesso.js") {
    return new Response(INGRESSO_JS, { headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-store" } });
  }

  // "Risorsa statica" si decide dal percorso, non solo dall'header Accept: una pagina chiesta con Accept */* va controllata lo stesso.
  const statica = /\.(js|mjs|css|png|jpe?g|webp|svg|ico|woff2?|json|map|webmanifest)$/i.test(percorso);
  const chiedeHtml = (request.headers.get("accept") ?? "").includes("text/html");
  const navigazione = !statica || chiedeHtml;

  const nega = () => chiedeHtml
    ? new Response(INGRESSO, { status: 401, headers: {
        "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-frame-options": "DENY",
        "content-security-policy": `default-src 'none'; script-src 'self'; connect-src 'self' ${SUPA}; frame-ancestors 'none'; base-uri 'none'`,
      } })
    : Response.redirect(`${HUB}/?app=${APP}`, 302);

  const segreto = Deno.env.get("COOKIE_SECRET") ?? "";
  const m = (request.headers.get("cookie") ?? "").match(/(?:^|;\s*)cav_sess=([^;]+)/);
  const chiave = Deno.env.get("CAV_SERVER_KEY") ?? "";
  if (!segreto || !chiave || !m) return nega();

  const p = await verifica(m[1], segreto).catch(() => null);
  if (!p || p.app !== APP || typeof p.tok !== "string" || typeof p.exp !== "number" || p.exp <= Date.now() / 1000) return nega();

  if (!navigazione) return; // risorsa statica: nessun dato, solo firma valida

  try {
    const r = await fetch(`${SUPA}/rest/v1/rpc/sessione_controlla`, {
      method: "POST",
      headers: { apikey: ANON, "Content-Type": "application/json" },
      body: JSON.stringify({ p_token: p.tok, p_app: APP, p_chiave: chiave }),
    });
    if (r.status === 429) return new Response("Troppe richieste: riprova tra un minuto.", { status: 429, headers: { "content-type": "text/plain; charset=utf-8", "retry-after": "60", "cache-control": "no-store" } });
    if (!r.ok) return nega();
    if ((await r.json()) !== true) return nega();
  } catch {
    return nega();
  }
  return;
};

export const config = { path: "/*" };
