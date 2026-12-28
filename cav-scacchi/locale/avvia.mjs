// npm run locale — apre l'app completa sul tuo computer, senza Supabase.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { startServer } from './server.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = {};
const file = path.join(root, 'supabase/functions/.env');
if (fs.existsSync(file)) for (const l of fs.readFileSync(file, 'utf8').split(/\r?\n/)) { const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.+?)\s*$/); if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, ''); }

const s = await startServer({ dir: path.join(root, 'locale/dati'), port: Number(process.env.API_PORT ?? 54321), env });
process.env.VITE_SUPABASE_URL = s.url;
process.env.VITE_SUPABASE_PUBLISHABLE_KEY = s.key;
process.env.VITE_LOCALE = '1';
const vite = await createServer({ root, server: { port: 5180, strictPort: true, host: 'localhost' } });
await vite.listen();
const ai = Object.keys(env).filter((k) => k.endsWith('_API_KEY'));
console.log(`\n  CAV-Scacchi è pronta\n\n  App            http://localhost:5180\n  Posta locale   ${s.url}/posta   (qui trovi le email di conferma)\n  Allenatore IA  ${ai.length ? `attivo con ${ai.length} fornitori` : 'solo motore: nessuna chiave in supabase/functions/.env'}\n\n  Per chiudere: Ctrl+C\n`);
const stop = async () => { await vite.close(); await s.close(); process.exit(0); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
