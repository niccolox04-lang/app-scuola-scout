// Doppio clic su "Prova chiavi IA.bat" (oppure npm run chiavi): aspetta che copi il tuo elenco, prova ogni chiave, prepara il testo per Supabase.
// Le chiavi restano negli appunti: non si salvano su disco e non compaiono sullo schermo. L'esito in esito-chiavi.log non le contiene.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import tls from 'node:tls';
import { provaTutti, slots } from '../supabase/functions/coach/providers.ts';

// Gli antivirus (per esempio Avast) firmano le connessioni con un certificato che sta solo in Windows: i controlli restano attivi, si aggiunge quell'elenco
if (tls.setDefaultCACertificates) tls.setDefaultCACertificates([...new Set([...tls.getCACertificates('default'), ...tls.getCACertificates('system')])]);

const PREFISSI = [[/\bgsk_\w{20,}/g, 'groq'], [/\bsk-or-v1-\w{20,}/g, 'openrouter'], [/\bsk-bl-[\w-]{20,}/g, 'bazaarlink'], [/\bnmk_live_\w{16,}/g, 'nomask'], [/\borx_live_\w{16,}/g, 'axforge'],
  [/\bnvapi-[\w-]{20,}/g, 'nvidia'], [/\bVENICE_INFERENCE_KEY_[\w-]{16,}/g, 'venice'], [/\bcfut_\w{16,}/g, 'cloudflare'], [/\bcsk-\w{20,}/g, 'cerebras'], [/\bAIza[\w-]{30,}/g, 'gemini'], [/\bsk-ant-[\w-]{20,}/g, 'anthropic']];
const NOMI = [[/^agnes/i, 'agnes'], [/^b\.ai/i, 'bai'], [/^ba+z/i, 'bazaarlink'], [/^groq/i, 'groq'], [/^mistral/i, 'mistral'], [/^no ?mask/i, 'nomask'], [/^nvidia/i, 'nvidia'], [/^open ?code/i, 'opencode'], [/^open ?router/i, 'openrouter'],
  [/^venice/i, 'venice'], [/^z\.?ai/i, 'zai'], [/^kilo/i, 'kilo'], [/^cerebras/i, 'cerebras'], [/^gemini|^google/i, 'gemini'], [/^axforge/i, 'axforge'], [/^deepseek/i, 'deepseek'], [/^together/i, 'together'], [/^openai/i, 'openai'], [/^anthropic|^claude/i, 'anthropic'], [/^cloudflare/i, 'cloudflare']];

/** Riconosce le chiavi da NOME_API_KEYS=…, dall'inizio della chiave o dal nome scritto subito dopo. */
export function leggi(t) {
  const k = {}; const metti = (id, v) => { (k[id] ??= new Set()).add(v); };
  for (const m of t.matchAll(/\b([A-Z]+)_API_KEYS?\s*=\s*([^\s]+)/g)) for (const v of m[2].split(',')) if (v) metti(m[1].toLowerCase(), v);
  for (const [r, id] of PREFISSI) for (const m of t.matchAll(r)) metti(id, m[0]);
  for (const m of t.matchAll(/(?:^|\s)([\w.-]{24,})[ \t]+([A-Za-z][A-Za-z. ]{2,14})/g)) { if (PREFISSI.some(([r]) => new RegExp(r.source).test(m[1]))) continue; const n = NOMI.find(([r]) => r.test(m[2])); if (n) metti(n[1], m[1]); }
  return { chiavi: Object.fromEntries(Object.entries(k).map(([id, s]) => [id, [...s]])), account: t.match(/CLOUDFLARE_ACCOUNT_ID\s*=\s*(\w+)/)?.[1] };
}

const ps = (c, input) => execFileSync('powershell', ['-NoProfile', '-Command', `[Console]::InputEncoding=[Console]::OutputEncoding=[Text.Encoding]::UTF8; ${c}`], { encoding: 'utf8', input });
// aspetta fino a dieci minuti che negli appunti compaia un elenco di chiavi
const ASPETTA = `$f=(Get-Date).AddMinutes(10); while((Get-Date) -lt $f){ try { $t=Get-Clipboard -Raw } catch { $t='' }; if($t -cmatch '_API_KEYS?\\s*=\\s*\\S|gsk_\\w{20}|sk-or-v1-|nvapi-|sk-ant-'){ $t; break }; Start-Sleep -Milliseconds 600 }`;

if (process.argv[1]?.endsWith('chiavi-ia.mjs')) {
  try { await fetch('https://openrouter.ai/api/v1/models', { signal: AbortSignal.timeout(15000) }); } catch (e) { console.log(`  Il programma non riesce a collegarsi a internet (${e.cause?.code ?? e.name}). Le chiavi non c'entrano: manda questa riga a Claude.`); process.exit(1); }
  console.log('\n  1. Seleziona il tuo elenco di chiavi e premi Ctrl+C.\n     Va bene com\'è, in qualunque ordine. Aspetto qui: appena lo copi parto da solo.\n');
  const { chiavi, account } = leggi(ps(ASPETTA)); const n = Object.values(chiavi).flat().length;
  if (!n) { console.log('  Non è arrivata nessuna chiave. Riapri il programma e riprova.'); process.exit(1); }
  console.log(`  2. Trovate ${n} chiavi di ${Object.keys(chiavi).length} fornitori. Le provo davvero, ci vuole meno di mezzo minuto…\n`);
  const mappa = { CLOUDFLARE_ACCOUNT_ID: account, ...Object.fromEntries(Object.entries(chiavi).map(([id, v]) => [`${id.toUpperCase()}_API_KEYS`, v.join(',')])) }; const env = (x) => mappa[x];
  console.warn = () => {}; const righe = []; const log = [`Prova del ${new Date().toLocaleString('it-IT')}. Qui non ci sono chiavi.`]; let ok = 0;
  for (const f of await provaTutti(env)) {
    if (chiavi[f.id] && !f.chiavi.length) { const t = `  NO  ${f.nome}: manca CLOUDFLARE_ACCOUNT_ID`; console.log(t); log.push(t); }
    const tieni = [];
    for (const c of f.chiavi) {
      const buona = c.ok || /Limite|lento/.test(c.motivo); if (buona) tieni.push(chiavi[f.id][c.n - 1]); if (c.ok) ok++;
      const t = `  ${c.ok ? 'ok ' : buona ? '~  ' : 'NO '} ${f.nome}${f.chiavi.length > 1 ? ` (chiave ${c.n})` : ''}: ${c.ok ? `${c.model}, ${(c.ms / 1000).toFixed(1)} s` : c.motivo}`; console.log(t); log.push(t);
    }
    // se nessuna chiave risponde, annota quali modelli offre quel fornitore: serve a correggere l'elenco
    if (f.chiavi.length && !f.chiavi.some((c) => c.ok)) { const s = slots(env).find((x) => x.p.id === f.id);
      try { const r = await fetch(`${s.url}/models`, { headers: { Authorization: `Bearer ${s.key}` }, signal: AbortSignal.timeout(6000) }); const j = await r.json().catch(() => ({})); log.push(`      /models: ${r.status} ${(j.data ?? []).map((m) => String(m.id)).slice(0, 150).join(' ')}`); } catch (e) { log.push(`      /models: ${e.name}`); } }
    if (tieni.length) { righe.push(`${f.id.toUpperCase()}_API_KEYS=${tieni.join(',')}`); if (f.id === 'cloudflare') righe.push(`CLOUDFLARE_ACCOUNT_ID=${account}`); }
  }
  let testo = log.join('\n') + '\n'; for (const k of Object.values(chiavi).flat()) testo = testo.replaceAll(k, '…');
  fs.writeFileSync(new URL('../esito-chiavi.log', import.meta.url), testo);
  if (!righe.length) { console.log('\n  Nessuna chiave funziona: non ho cambiato gli appunti.'); process.exit(1); }
  ps('Set-Clipboard -Value ([Console]::In.ReadToEnd())', righe.join('\n'));
  const url = 'https://supabase.com/dashboard/project/rcdgwcygiqsnorhwqlxb/functions/secrets';
  console.log(`\n  3. Funzionano ${ok} chiavi su ${n}. Quelle buone sono già negli appunti.\n     Si apre Supabase: clicca nel campo "Name", premi Ctrl+V e poi Save.\n     ${url}\n`);
  ps(`Start-Process '${url}'`);
}
