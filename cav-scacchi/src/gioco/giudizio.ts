// Giudizio e spiegazione di una mossa senza IA: fatti ricavati dal motore e dalla posizione.
import { Chess, type Move } from 'chess.js';
import { fromUci } from '../../supabase/functions/_shared/rules.ts';
import { it, PEZZO_ART } from '../lib/formato.ts';
import { analyse, type Line, winPct } from '../lib/motore.ts';
import { mosse } from '../contenuti/geometria.ts';

export type Voto = 'migliore' | 'ottima' | 'buona' | 'imprecisa' | 'errore' | 'grave' | 'libro';
export const VOTI: Record<Voto, string> = { migliore: 'La migliore', ottima: 'Ottima', buona: 'Buona', imprecisa: 'Imprecisa', errore: 'Errore', grave: 'Errore grave', libro: 'Da manuale' };
const VAL: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
export const precisione = (loss: number) => Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669));
export interface Giudizio { voto: Voto; loss: number; best: Line | null; after: Line | null; cp: number; testo: string }

function forks(g: Chess, m: Move): string[] {   // pezzi di valore attaccati dalla casa d'arrivo
  if (m.piece === 'k') return [];
  const me = m.color; const p = m.promotion ?? m.piece; const occ: string[] = []; const by: Record<string, string> = {};
  for (const r of g.board()) for (const c of r) if (c) { occ.push(c.square); if (c.color !== me) by[c.square] = c.type; }
  const reach = p === 'p' ? [-1, 1].map((d) => String.fromCharCode(m.to.charCodeAt(0) + d) + (+m.to[1] + (me === 'w' ? 1 : -1))) : attacchi(p, m.to, occ);
  return reach.filter((s) => by[s] && (by[s] === 'k' || VAL[by[s]] > VAL[p] || (VAL[by[s]] >= 3 && !g.isAttacked(s as 'a1', me === 'w' ? 'b' : 'w')))).map((s) => by[s]);
}
/** Case controllate, compresa la prima occupata su ogni linea. */
export function attacchi(p: string, from: string, occ: string[]): string[] {
  const free = mosse(p, from, occ); if (p === 'n' || p === 'k') return mosse(p, from);
  return [...free, ...occ.filter((o) => o !== from && mosse(p, from, occ.filter((x) => x !== o)).includes(o))];
}
/** Cosa fa una mossa, in poche parole. */
export function descrivi(fen: string, uci: string, line?: Line | null): string {
  const g = new Chess(fen); const m = g.move(fromUci(uci));
  if (g.isCheckmate()) return 'dà scacco matto';
  if (line?.mate && line.mate > 0) return `porta al matto in ${line.mate}`;
  const f = forks(g, m);
  if (f.length > 1) return `attacca insieme ${f.slice(0, 2).map((x) => PEZZO_ART[x]).join(' e ')}`;
  if (m.promotion) return 'promuove il pedone';
  if (m.captured) { const safe = !g.isAttacked(m.to, g.turn()); return safe ? `prende ${PEZZO_ART[m.captured]} gratis` : VAL[m.captured] > VAL[m.piece] ? `guadagna materiale prendendo ${PEZZO_ART[m.captured]}` : `cattura ${PEZZO_ART[m.captured]}`; }
  if (m.san.startsWith('O-O')) return 'mette il re al sicuro';
  if (g.isCheck()) return 'dà scacco e costringe a rispondere';
  if (new Chess(fen).isAttacked(m.from, g.turn()) && !g.isAttacked(m.to, g.turn()) && m.piece !== 'p') return `mette in salvo ${PEZZO_ART[m.piece]}`;
  if (f.length === 1 && f[0] !== 'k') return `attacca ${PEZZO_ART[f[0]]}`;
  if ('nb'.includes(m.piece) && /[18]$/.test(m.from) && !/[18]$/.test(m.to)) return 'sviluppa un pezzo';
  if (m.piece === 'p' && /^[cdef][45]$/.test(m.to)) return 'lotta per il centro';
  return GENERICA;
}
export const GENERICA = 'migliora la posizione';
/** Come può punire l'avversario. */
function punizione(fen: string, uci: string, after: Line | null): string {
  if (!after?.uci.length) return '';
  const g = new Chess(fen); g.move(fromUci(uci)); const f2 = g.fen(); const r = new Chess(f2).move(fromUci(after.uci[0]));
  if (after.mate && after.mate > 0) return after.mate === 1 ? `Dopo ${it(r.san)} è scacco matto.` : `Con ${it(r.san)} l'avversario arriva al matto in ${after.mate}.`;
  const what = descrivi(f2, after.uci[0], after);
  return `L'avversario può rispondere ${it(r.san)}: ${what}.`;
}
export async function giudica(fen: string, uci: string, opt: { ms?: number; depth?: number; before?: Line[]; dopo?: Line[] } = {}): Promise<Giudizio> {
  const { ms = 700, depth = 13 } = opt;
  const before = opt.before ?? await analyse(fen, { lines: 3, ms, depth }); const best = before[0] ?? null;
  const g = new Chess(fen); g.move(fromUci(uci)); const f2 = g.fen();
  if (g.isCheckmate()) return { voto: 'migliore', loss: 0, best, after: null, cp: 20000, testo: 'Scacco matto. Partita finita!' };
  const same = before.find((l) => l.uci[0] === uci);
  const after = g.isGameOver() ? null : (opt.dopo ?? await analyse(f2, { ms, depth }))[0] ?? null;
  const cp = g.isGameOver() ? 0 : after ? -after.cp : same?.cp ?? 0;
  if (!best) return { voto: 'buona', loss: 0, best, after, cp, testo: '' };
  const top = best.uci[0] === uci; const loss = top ? 0 : Math.max(0, winPct(best.cp) - winPct(cp));
  const missed = Boolean(best.mate && best.mate > 0 && best.mate <= 3 && cp < 15000);
  const voto: Voto = top ? 'migliore' : missed && loss < 10 ? 'imprecisa' : loss <= 2 ? 'ottima' : loss <= 5 ? 'buona' : loss <= 11 ? 'imprecisa' : loss <= 22 ? 'errore' : 'grave';
  const bs = it(new Chess(fen).move(fromUci(best.uci[0])).san); const me = descrivi(fen, uci, same); const b = descrivi(fen, best.uci[0], best);
  const testo = top || voto === 'ottima' ? `Bene: ${me}.` : voto === 'buona' ? `Va bene: ${me}. Ancora più forte ${bs}, che ${b}.` : `${voto === 'imprecisa' ? '' : `${punizione(fen, uci, after)} `}Meglio ${bs}: ${b}.`;
  return { voto, loss, best, after, cp, testo };
}
