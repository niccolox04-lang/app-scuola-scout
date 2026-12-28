// Sceglie le tattiche dal database pubblico di Lichess (CC0) e le divide per tema.
// Uso: node scripts/crea-tattiche.mjs <file.csv>   (CSV già decompresso da database.lichess.org)
import fs from 'node:fs';
import readline from 'node:readline';
import { Chess } from 'chess.js';

// chiave file -> temi Lichess che lo definiscono, dal più specifico al più generico
const TEMI = [
  ['matto-affogato', ['smotheredMate']],
  ['ultima-traversa', ['backRankMate']],
  ['doppio-scacco', ['doubleCheck']],
  ['mossa-intermedia', ['intermezzo']],
  ['raggi-x', ['xRayAttack']],
  ['zugzwang', ['zugzwang']],
  ['pezzo-intrappolato', ['trappedPiece']],
  ['infilata', ['skewer']],
  ['promozione', ['promotion']],
  ['deviazione', ['deflection']],
  ['adescamento', ['attraction']],
  ['difesa', ['defensiveMove']],
  ['mossa-tranquilla', ['quietMove']],
  ['matto-in-1', ['mateIn1']],
  ['scoperta', ['discoveredAttack']],
  ['inchiodatura', ['pin']],
  ['forchetta', ['fork']],
  ['pezzo-indifeso', ['hangingPiece']],
  ['matto-in-3', ['mateIn3']],
  ['matto-in-2', ['mateIn2']],
  ['finale-torre', ['rookEndgame']],
  ['finale-pedoni', ['pawnEndgame']],
  ['sacrificio', ['sacrifice']],
  ['attacco-al-re', ['kingsideAttack', 'exposedKing', 'attackingF2F7']],
];
const FASCE = [0, 800, 1050, 1300, 1600, 1900, 2600];
const PER_FASCIA = 45;
const cassetti = Object.fromEntries(TEMI.map(([k]) => [k, FASCE.slice(1).map(() => [])]));

function valida(fen, mosse, tema) {
  try {
    const g = new Chess(fen);
    for (const u of mosse) g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
    return tema.startsWith('matto-in') || tema === 'ultima-traversa' || tema === 'matto-affogato' ? g.isCheckmate() : true;
  } catch { return false; }
}

const righe = readline.createInterface({ input: fs.createReadStream(process.argv[2]) });
let lette = 0;
for await (const r of righe) {
  const c = r.split(',');
  if (c.length < 8 || c[0] === 'PuzzleId') continue;
  lette++;
  const [id, fen, mosse, rating, dev, pop, giocate, temi] = c;
  if (+dev > 95 || +pop < 88 || +giocate < 300) continue;
  const fascia = FASCE.findIndex((f, i) => +rating >= f && +rating < (FASCE[i + 1] ?? 0));
  if (fascia < 0) continue;
  const t = new Set(temi.split(' '));
  if (t.has('veryLong')) continue;
  // tra i temi adatti sceglie il cassetto meno pieno, così anche quelli generici si riempiono
  const adatti = TEMI.filter(([k, l]) => l.some((x) => t.has(x)) && cassetti[k][fascia].length < PER_FASCIA);
  if (!adatti.length) continue;
  adatti.sort((a, b) => cassetti[a[0]][fascia].length - cassetti[b[0]][fascia].length);
  const [k] = adatti[0];
  if (!valida(fen, mosse.split(' '), k)) continue;
  cassetti[k][fascia].push([id, fen, mosse, +rating]);
}
let tot = 0;
for (const [k, f] of Object.entries(cassetti)) {
  const l = f.flat().sort((a, b) => a[3] - b[3]);
  tot += l.length;
  fs.writeFileSync(`public/dati/tattiche/${k}.json`, JSON.stringify(l));
  console.log(k.padEnd(20), f.map((x) => String(x.length).padStart(3)).join(' '), l.length);
}
console.log({ lette, tot });
