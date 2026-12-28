// npm run verifica:supabase — controlla che il progetto online sia configurato bene. Legge soltanto, non modifica nulla.
import fs from 'node:fs';
const env = { ...process.env };
for (const f of ['.env', '.env.local']) if (fs.existsSync(f)) for (const l of fs.readFileSync(f, 'utf8').split(/\r?\n/)) { const m = l.match(/^\s*(VITE_[A-Z_]+)\s*=\s*(.+?)\s*$/); if (m) env[m[1]] ??= m[2].replace(/^["']|["']$/g, ''); }
const url = env.VITE_SUPABASE_URL?.replace(/\/$/, ''); const key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
if (!url || !key) { console.log('Mancano VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY nel file .env.local'); process.exit(1); }
let ko = 0; const say = (ok, t, fix) => { console.log(`${ok ? '  ok  ' : '  NO  '}${t}${ok ? '' : `\n        → ${fix}`}`); if (!ok) ko++; };
const h = { apikey: key, 'Content-Type': 'application/json' }; const get = (p, o = {}) => fetch(url + p, { ...o, headers: { ...h, ...o.headers } });
const segreta = /^sb_secret_/.test(key) || (() => { try { return JSON.parse(Buffer.from(key.split('.')[1], 'base64url')).role === 'service_role'; } catch { return false; } })();
say(!segreta, 'La chiave è quella pubblica', 'Stai usando una chiave segreta! Metti la chiave "publishable" e rigenera subito quella segreta.');
if (segreta) process.exit(1);
try {
  const s = await get('/auth/v1/settings'); const j = s.ok ? await s.json() : null;
  say(s.ok, 'Il progetto risponde e la chiave è valida', 'Controlla indirizzo e chiave in .env.local');
  if (j) { say(j.mailer_autoconfirm === false, 'La conferma via email è obbligatoria', 'Authentication > Sign In / Providers > Email: attiva "Confirm email"'); say(!j.disable_signup, 'Le registrazioni sono aperte', 'Authentication > Sign In / Providers: attiva "Allow new users to sign up"'); }
  for (const f of ['me', 'find_opponent', 'leaderboard', 'admin_overview', 'waiting', 'push_take']) {
    const r = await get(`/rest/v1/rpc/${f}`, { method: 'POST', body: '{}' }); const e = await r.json().catch(() => ({}));
    say(!r.ok && !(f === 'me' && e.code === 'PGRST202') && !(e.code === 'PGRST202' && !/hint|parameters/i.test(JSON.stringify(e))), `Funzione ${f}: presente e chiusa a chi non ha fatto l'accesso`, r.ok ? 'È aperta a tutti: riesegui la migrazione 0005_permissions.sql' : 'Manca: esegui le migrazioni in supabase/migrations');
  }
  for (const f of ['play-move', 'coach']) { const r = await get(`/functions/v1/${f}`, { method: 'POST', body: '{}' }); say([400, 401, 403].includes(r.status), `Edge Function ${f}: pubblicata e protetta`, r.status === 404 ? `Manca: npx supabase functions deploy ${f} --no-verify-jwt` : `Risposta inattesa (${r.status}): guarda i log della funzione`); }
  { const r = await get('/functions/v1/avvisi', { method: 'POST', body: '{}' }); say(r.status === 200, 'Edge Function avvisi: pubblicata e funzionante', r.status === 404 ? 'Manca: npx supabase functions deploy avvisi --no-verify-jwt' : `Risposta inattesa (${r.status}): guarda i log della funzione`); }
} catch (e) { say(false, 'Collegamento al progetto', `Non riesco a collegarmi: ${e.message}`); }
console.log(ko ? `\n${ko} cose da sistemare.` : '\nTutto a posto. Manca solo la prova vera: registrati con la tua email @lcavour.it e controlla che arrivi il messaggio.');
process.exitCode = ko ? 1 : 0;
