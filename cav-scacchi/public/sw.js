// CAV-Scacchi: tiene pronti i file dell'app. I dati (Supabase) non passano mai da qui.
const FISSI = 'cav-fissi-1', PAGINA = 'cav-pagina-1', DATI = 'cav-dati-1';
const MAX = 140;

self.addEventListener('install', (e) => { e.waitUntil(caches.open(PAGINA).then((c) => c.add('/')).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => ![FISSI, PAGINA, DATI].includes(n)).map((n) => caches.delete(n)))).then(() => self.clients.claim())); });

const buona = (r) => r.ok && r.status === 200;
const html = (r) => (r.headers.get('content-type') ?? '').includes('text/html');
async function metti(nome, req, r) { const c = await caches.open(nome); await c.put(req, r); const k = await c.keys(); for (const v of k.slice(0, Math.max(0, k.length - MAX))) await c.delete(v); }

self.addEventListener('fetch', (e) => {
  const req = e.request; const u = new URL(req.url);
  if (req.method !== 'GET' || u.origin !== location.origin || req.headers.has('range')) return;
  if (req.mode === 'navigate') {   // prima la rete, così l'app è sempre aggiornata
    if (/\.\w+$/.test(u.pathname)) return;
    e.respondWith(fetch(req).then((r) => { if (buona(r) && html(r)) e.waitUntil(metti(PAGINA, '/', r.clone())); return r; }).catch(async () => (await caches.match('/', { cacheName: PAGINA })) ?? Response.error()));
    return;
  }
  if (u.pathname.startsWith('/assets/')) {   // nome diverso a ogni versione: si può tenere
    e.respondWith(caches.match(req, { cacheName: FISSI }).then((c) => c ?? fetch(req).then((r) => { if (buona(r) && !html(r)) e.waitUntil(metti(FISSI, req, r.clone())); return r; })));
    return;
  }
  if (/^\/(tattiche|dati|stockfish)\//.test(u.pathname)) {   // subito la copia, intanto si aggiorna
    e.respondWith(caches.match(req, { cacheName: DATI }).then((c) => {
      const rete = fetch(req).then((r) => { if (buona(r) && !html(r)) e.waitUntil(metti(DATI, req, r.clone())); return r; });
      if (c) { e.waitUntil(rete.catch(() => {})); return c; }
      return rete;
    }));
  }
});

// L'avviso arriva vuoto: il testo è qui, così nessun dato della partita passa dai servizi dei browser.
self.addEventListener('push', (e) => {
  e.waitUntil(self.registration.showNotification('Tocca a te', { body: 'C\'è una mossa o una sfida che ti aspetta.', icon: '/icone/icona-192.png', tag: 'turno', renotify: true, lang: 'it' }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (l) => {
    if (!l[0]) return self.clients.openWindow('/gioca');
    await l[0].focus(); l[0].postMessage({ vai: '/gioca' });
  }));
});
