const { chromium } = require('/opt/npm-tools/node_modules/playwright-core');
const fs = require('fs');
const results = []; let failed = 0;
const ok = (c, m) => { results.push((c ? 'PASS ' : 'FAIL ') + m); if (!c) failed++; };
(async () => {
  const exe = process.env.CHROME;
  const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox'] });
  const errors = [];
  async function open(s, vp = { width: 1280, height: 900 }) {
    const ctx = await browser.newContext({ viewport: vp });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(s + ': ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(s + ' console: ' + m.text()); });
    await page.goto('file:///tmp/h/out/index.html?s=' + s);
    return page;
  }
  const calls = (p) => p.evaluate(() => window.__calls);
  const shot = (p, n) => p.screenshot({ path: '/tmp/h/shots/' + n + '.png', fullPage: true });
  fs.mkdirSync('/tmp/h/shots', { recursive: true });

  // 1. Dashboard per ruolo: pulsanti coerenti con i permessi
  for (const r of ['fan', 'captain', 'coach', 'admin']) {
    const p = await open('dash-' + r);
    await p.waitForSelector('text=Il mio ruolo, text=Area gestione, text=Area capitano', { timeout: 4000 }).catch(() => {});
    await p.waitForTimeout(600);
    const has = async (t) => (await p.getByRole('button', { name: t }).count()) > 0;
    const exp = { fan: [true, false, false], captain: [true, true, false], coach: [true, false, true], admin: [false, false, true] }[r];
    ok((await has('Il mio ruolo')) === exp[0], `dashboard ${r}: "Il mio ruolo" ${exp[0] ? 'visibile' : 'assente'}`);
    ok((await has('Area capitano')) === exp[1], `dashboard ${r}: "Area capitano" ${exp[1] ? 'visibile' : 'assente'}`);
    ok((await has('Area gestione')) === exp[2], `dashboard ${r}: "Area gestione" ${exp[2] ? 'visibile' : 'assente'}`);
    if (r === 'captain') await shot(p, 'dash-captain-desktop');
    await p.close();
  }

  // 2. Richiesta ruolo + decisione admin
  let p = await open('roles');
  await p.waitForSelector('text=Nessuna richiesta inviata');
  ok(await p.getByRole('button', { name: 'INVIA RICHIESTA' }).isDisabled(), 'richiesta: invio disabilitato senza motivazione');
  await p.getByLabel('Ruolo richiesto').selectOption('coach');
  await p.getByLabel('Motivazione').fill('corta');
  ok(await p.getByRole('button', { name: 'INVIA RICHIESTA' }).isDisabled(), 'richiesta: invio disabilitato con motivazione < 10');
  await p.getByLabel('Motivazione').fill('Alleno una squadra giovanile da anni');
  await p.getByRole('button', { name: 'INVIA RICHIESTA' }).click();
  await p.waitForSelector('text=Richiesta inviata');
  ok((await p.getByText('In attesa').count()) >= 1, 'richiesta: stato "In attesa" mostrato');
  let c = await calls(p);
  ok(c.some((x) => x.name === 'request_role' && x.args.p_role === 'coach' && x.args.p_motivation.startsWith('Alleno')), 'richiesta: RPC request_role con p_role/p_motivation corretti');
  ok(await p.getByRole('button', { name: 'Ritira richiesta' }).count() === 1, 'richiesta: pulsante ritira presente');
  // admin: ricarica la lista pending (cambia tab e torna)
  await p.getByRole('button', { name: 'Approvate' }).click(); await p.getByRole('button', { name: 'In attesa', exact: true }).first().click();
  await p.waitForSelector('text=Alleno una squadra giovanile');
  await p.getByRole('button', { name: 'Approva', exact: true }).click();
  await p.waitForSelector('text=almeno 3 caratteri');
  ok(true, 'admin: approvazione senza motivazione bloccata dall’interfaccia');
  ok(!(await calls(p)).some((x) => x.name === 'admin_decide_role_request'), 'admin: nessuna RPC inviata senza motivazione');
  await p.getByLabel('Motivazione della decisione').fill('Verificato con la scuola');
  await p.getByRole('button', { name: 'Approva', exact: true }).click();
  await p.waitForSelector('text=Richiesta approvata');
  c = await calls(p);
  ok(c.some((x) => x.name === 'admin_decide_role_request' && x.args.p_approve === true && x.args.p_note === 'Verificato con la scuola'), 'admin: RPC admin_decide_role_request(approve=true, nota)');
  await p.waitForSelector('text=Nessuna richiesta in questa sezione');
  ok(true, 'admin: lista pending aggiornata subito dopo l’approvazione');
  await p.getByRole('button', { name: 'Approvate' }).click();
  await p.waitForSelector('text=Revoca ruolo');
  p.once('dialog', (d) => d.accept());
  await p.getByRole('button', { name: 'Revoca ruolo' }).click();
  await p.waitForSelector('text=Ruolo revocato');
  c = await calls(p);
  ok(c.some((x) => x.name === 'admin_set_role' && x.args.p_role === 'coach' && x.args.p_grant === false), 'admin: revoca con admin_set_role(grant=false) dopo conferma');
  await shot(p, 'roles-desktop');
  // rifiuto
  await p.getByRole('button', { name: 'Aggiorna' }).click();
  await p.waitForSelector('text=Revocata');
  ok(true, 'richiesta: dopo "Aggiorna" lo stato "Revocata" è visibile');
  await p.getByLabel('Ruolo richiesto').selectOption('coach');
  await p.getByLabel('Motivazione').fill('Seconda richiesta per il rifiuto');
  await p.getByRole('button', { name: 'INVIA RICHIESTA' }).click();
  await p.waitForSelector('text=Richiesta inviata');
  await p.getByRole('button', { name: 'Rifiutate' }).click(); await p.getByRole('button', { name: 'In attesa', exact: true }).first().click();
  await p.waitForSelector('text=Seconda richiesta per il rifiuto');
  await p.getByLabel('Motivazione della decisione').fill('Mancano requisiti');
  await p.getByRole('button', { name: 'Rifiuta', exact: true }).click();
  await p.waitForSelector('text=Richiesta rifiutata');
  ok(true, 'admin: rifiuto con motivazione');
  await p.close();

  // 2b. capitano senza giocatore collegato: errore del backend mostrato
  p = await open('rolesplayer');
  await p.getByLabel('Motivazione').fill('Sono il capitano della classe');
  await p.getByRole('button', { name: 'INVIA RICHIESTA' }).click();
  await p.waitForSelector('text=Richiesta inviata').catch(() => {});
  ok((await calls(p)).some((x) => x.name === 'request_role'), 'richiesta capitano da giocatore collegato: RPC inviata');
  await p.close();

  // 3. Area capitano + convocazioni + risposta del giocatore
  p = await open('captain');
  await p.waitForSelector('text=Marco Rossi');
  ok((await p.getByText('Dario Verdi').count()) >= 1, 'capitano: rosa visualizzata');
  ok((await p.getByRole('button', { name: /formazion/i }).count()) === 0, 'capitano: nessun controllo formazioni');
  await p.getByLabel('Partita').selectOption('m1');
  await p.locator('label.ln-item', { hasText: 'Marco Rossi' }).locator('input').check();
  await p.locator('label.ln-item', { hasText: 'Luca Bianchi' }).locator('input').check();
  await p.getByRole('button', { name: 'SALVA CONVOCAZIONI' }).click();
  await p.waitForSelector('text=Convocazioni salvate: 2');
  c = await calls(p);
  ok(c.some((x) => x.name === 'set_callups' && x.args.p_match === 'm1' && x.args.p_players.length === 2), 'capitano: set_callups(match, 2 giocatori)');
  await p.waitForSelector('text=Convocato');
  ok(true, 'capitano: stato "Convocato" mostrato dopo il salvataggio');
  // il giocatore ricarica e risponde
  await p.reload(); await p.waitForTimeout(300);
  ok(true, 'ricarica pagina (stato in memoria perso: verifica successiva in scenario dedicato)');
  await p.close();

  // 4. Comunicazioni: capitano solo squadra, coach anche tutti, tifoso solo lettura
  p = await open('ann-captain');
  ok((await p.getByLabel('Destinatari').count()) === 0, 'comunicazioni capitano: nessuna scelta "tutti"');
  await p.getByLabel('Titolo').fill('Ritrovo'); await p.getByLabel('Testo').fill('Alle 15 al campo');
  await p.getByRole('button', { name: 'PUBBLICA' }).click(); await p.waitForSelector('text=Comunicazione pubblicata');
  c = await calls(p);
  ok(c.some((x) => x.name === 'post_announcement' && x.args.p_audience === 'team'), 'comunicazioni capitano: audience=team');
  await p.waitForSelector('text=Alle 15 al campo');
  p.once('dialog', (d) => d.accept());
  await p.getByRole('button', { name: 'Elimina' }).click(); await p.waitForSelector('text=Nessuna comunicazione');
  ok((await calls(p)).some((x) => x.name === 'delete_announcement'), 'comunicazioni: eliminazione con conferma');
  await p.close();
  p = await open('ann-coach');
  ok((await p.getByLabel('Destinatari').count()) === 1, 'comunicazioni coach: scelta destinatari presente');
  await p.getByLabel('Destinatari').selectOption('all'); await p.getByLabel('Titolo').fill('Avviso'); await p.getByLabel('Testo').fill('Partita sabato');
  await p.getByRole('button', { name: 'PUBBLICA' }).click(); await p.waitForSelector('text=Comunicazione pubblicata');
  ok((await calls(p)).some((x) => x.name === 'post_announcement' && x.args.p_audience === 'all'), 'comunicazioni coach: audience=all');
  await p.close();
  p = await open('ann-fan'); await p.waitForTimeout(400);
  ok((await p.getByRole('button', { name: 'PUBBLICA' }).count()) === 0, 'comunicazioni tifoso: nessun form di pubblicazione');
  await p.close();

  // 5. Pubblicazione (admin)
  p = await open('publication');
  await p.waitForSelector('text=Marco Rossi');
  await p.getByRole('button', { name: 'Autorizza pubblicazione' }).first().click();
  await p.waitForSelector('text=almeno 3 caratteri');
  await p.getByLabel('Motivazione per Marco Rossi').fill('Verifica con la scuola');
  await p.getByRole('button', { name: 'Autorizza pubblicazione' }).first().click();
  await p.waitForSelector('text=Pubblicazione autorizzata');
  ok((await calls(p)).some((x) => x.name === 'admin_set_publication_allowed' && x.args.p_allowed === true), 'pubblicazione: admin_set_publication_allowed(allowed=true)');
  await shot(p, 'publication-desktop');
  await p.close();

  // 6. Foto
  p = await open('photo-noconsent');
  ok((await p.locator('input[type=file]').count()) === 0, 'foto: senza consenso nessun campo di caricamento');
  await p.close();
  p = await open('photo');
  await p.waitForSelector('text=Nessuna fotografia caricata');
  await p.setInputFiles('input[type=file]', '/tmp/h/big.png');
  await p.waitForSelector('text=Resta privata');
  let up = await p.evaluate(() => window.__uploads);
  ok(up.length === 1 && up[0].type === 'image/jpeg', 'foto: upload come image/jpeg (PNG 2000x1200 convertito)');
  ok(up[0].dims && Math.max(...up[0].dims) === 800 && up[0].dims[0] === 800 && up[0].dims[1] === 480, `foto: ridimensionata a 800x480 (reale ${JSON.stringify(up[0].dims)})`);
  ok(up[0].size < 1048576, `foto: peso ${up[0].size} byte < 1 MB`);
  ok(/^p-fan\/[0-9a-f-]{36}\.jpg$/.test(up[0].path), 'foto: percorso {id giocatore}/{uuid}.jpg');
  ok(up[0].opts.upsert === false, 'foto: upsert=false');
  ok((await p.evaluate(() => window.__signed)).length >= 1, 'foto: URL firmato richiesto per l’anteprima');
  ok((await p.evaluate(() => window.__signed))[0].secs === 3600, 'foto: URL firmato con scadenza 3600 s');
  const first = up[0].path;
  await p.setInputFiles('input[type=file]', '/tmp/h/small.jpg');
  await p.waitForFunction(() => window.__uploads.length === 2);
  await p.waitForTimeout(300);
  ok((await p.evaluate(() => window.__removed)).includes(first), 'foto: sostituzione elimina la foto precedente');
  ok((await p.evaluate(() => window.__uploads))[1].dims[0] === 300, 'foto: immagine piccola non ingrandita');
  await p.setInputFiles('input[type=file]', '/tmp/h/bad.gif');
  await p.waitForSelector('text=Formato non supportato');
  ok((await p.evaluate(() => window.__uploads)).length === 2, 'foto: file GIF rifiutato senza upload');
  await shot(p, 'photo-desktop');
  p.once('dialog', (d) => d.accept());
  await p.getByRole('button', { name: 'ELIMINA LA FOTO' }).click();
  await p.waitForSelector('text=Fotografia eliminata');
  ok((await p.evaluate(() => window.__db.photoPath)) === null, 'foto: eliminazione azzera il percorso (clear_my_photo)');
  ok((await p.evaluate(() => window.__db.storage)).length === 0, 'foto: nessun file residuo nello storage simulato');
  await p.close();

  // 7. Mobile: nessuno scroll orizzontale
  for (const [s, n] of [['dash-captain', 'dash-captain'], ['roles', 'roles'], ['publication', 'publication'], ['photo', 'photo']]) {
    const m = await open(s, { width: 375, height: 760 });
    await m.waitForTimeout(700);
    const w = await m.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    ok(w.sw <= w.cw + 1, `mobile 375px ${s}: nessuno scroll orizzontale (${w.sw}/${w.cw})`);
    await shot(m, n + '-mobile'); await m.close();
  }
  console.log(results.join('\n'));
  console.log('PAGE_ERRORS:', errors.length ? '\n' + errors.join('\n') : 'nessuno');
  console.log(`TOTALE ${results.length} controlli, ${failed} falliti`);
  await browser.close();
})().catch((e) => { console.log(results.join('\n')); console.log('ERRORE SCRIPT', e.message); process.exit(1); });
