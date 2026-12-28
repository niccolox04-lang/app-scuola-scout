// Il Cammino: sei un pedone che sale dalla seconda all'ottava traversa. Un mondo per traversa.
import { Chess } from 'chess.js';
import type { Arrow, Mark } from '../scacchiera/Scacchiera.tsx';
import type { Color } from '../lib/tipi.ts';
import { PEZZO_ART } from '../lib/formato.ts';
import { CASE, fenPezzo, minimo, mosse, scura } from './geometria.ts';
import { APERTURE, FINALI } from './repertorio.ts';
import { mescola, type Puzzle, scegli, tema } from './temi.ts';

export type Step =
  | { k: 'idea'; t: string; x: string; fen?: string; side?: Color; arrows?: Arrow[]; marks?: Record<string, Mark> }
  | { k: 'mossa'; q: string; fen: string; side: Color; pre?: string; line: string[]; alt?: string[]; any?: 'matto' | 'scacco'; why?: string; hint?: string; arrow?: boolean; puzzle?: { id: string; theme: string; rating: number } }
  | { k: 'casa'; q: string; fen?: string; side?: Color; ok: string[]; muri?: string[]; coords?: boolean; why?: string; hint?: string }
  | { k: 'raccogli'; q: string; p: string; from: string; stelle: string[]; muri: string[]; min: number; hint?: string }
  | { k: 'scelta'; q: string; fen?: string; side?: Color; marks?: Record<string, Mark>; opt: string[]; ok: number; why: string; hint?: string }
  | { k: 'coppie'; q: string; pairs: [string, string][]; hint?: string }
  | { k: 'gioca'; q: string; fen: string; side: Color; goal: 'mate' | 'promo' | 'draw'; keep?: number; hint: string };
export type Livello = 1 | 2 | 3;
export interface Lezione { id: string; n: string; icona: string; build: (l: Livello) => Step[] | Promise<Step[]> }
export interface Mondo { n: number; t: string; s: string; colore: string; lezioni: Lezione[] }

const VUOTA = '8/8/8/8/8/8/8/8 w - - 0 1';
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const some = <T,>(a: T[], n: number) => mescola(a).slice(0, n);
const idea = (t: string, x: string, fen?: string, extra: Partial<Extract<Step, { k: 'idea' }>> = {}): Step => ({ k: 'idea', t, x, fen, ...extra });
const mossa = (q: string, fen: string, line: string, why: string, extra: Partial<Extract<Step, { k: 'mossa' }>> = {}): Step => ({ k: 'mossa', q, fen, side: fen.split(' ')[1] as Color, line: line.split(' '), why, ...extra });
/** Domanda a scelta: la prima opzione è quella giusta, poi si mescolano. */
const scelta = (q: string, opt: string[], why: string, fen?: string, side?: Color): Step => { const m = mescola(opt); return { k: 'scelta', q, opt: m, ok: m.indexOf(opt[0]), why, fen, side }; };
const vero = (q: string, si: boolean, why: string, fen?: string): Step => ({ k: 'scelta', q, opt: ['Vero', 'Falso'], ok: si ? 0 : 1, why, fen });

export const daPuzzle = (p: Puzzle, theme: string, q?: string): Step => {
  const [id, fen, mv, rating] = p; const m = mv.split(' '); const t = tema(theme);
  return { k: 'mossa', q: q ?? `${fen.split(' ')[1] === 'w' ? 'Il nero' : 'Il bianco'} muove: trova la mossa migliore`, fen, pre: m[0], side: fen.split(' ')[1] === 'w' ? 'b' : 'w', line: m.slice(1), any: theme === 'matto-in-1' ? 'matto' : undefined, hint: t?.hint, why: t ? `${t.n}. ${t.d}` : undefined, puzzle: { id, theme, rating } };
};
const tattiche = async (theme: string, n: number, base: number, l: Livello) => (await scegli(theme, n, base + (l - 1) * 220, base + 330 + (l - 1) * 240)).map((p) => daPuzzle(p, theme));

/* ---- generatori ---- */
const tocca = (l: Livello, n: number): Step[] => some(CASE, n).map((s) => ({ k: 'casa', q: `Tocca la casa ${s}`, ok: [s], coords: l === 1, side: l === 3 ? pick<Color>(['w', 'b']) : 'w', hint: `Colonna ${s[0]}, traversa ${s[1]}.` }));
const colore = (): Step => { const s = pick(CASE), v = Math.random() < 0.5; return vero(`La casa ${s} è ${v ? 'scura' : 'chiara'}`, scura(s) === v, `${s} è ${scura(s) ? 'scura' : 'chiara'}. Ricorda: a1 è scura, e case vicine hanno colori opposti.`); };
function dove(p: string, l: Livello): Step {
  const pool = CASE.filter((s) => { const n = mosse(p, s).length; return p === 'n' || p === 'k' ? (l === 1 ? n <= 4 : n >= 5) : n <= (l === 1 ? 7 : 14); });
  const muri: string[] = []; let from = pick(pool);
  if (p !== 'n' && p !== 'k') for (let i = 0; i < 200; i++) { from = pick(CASE); muri.length = 0; muri.push(...some(mosse(p, from).filter((s) => !mosse('k', from).includes(s)), p === 'q' ? 6 : 3)); if (mosse(p, from, muri).length <= (l === 1 ? 7 : 10) && mosse(p, from, muri).length > 2) break; }
  return { k: 'casa', q: `Tocca tutte le case dove può andare ${PEZZO_ART[p]}`, fen: fenPezzo(p, from), ok: mosse(p, from, muri), hint: muri.length ? 'I muri fermano il pezzo: non si possono saltare.' : undefined, muri };
}
function stelle(p: string, n: number, walls: number): Step {
  for (let tent = 0; tent < 300; tent++) {
    const c = some(CASE, 1 + n + walls); const from = c[0], st = c.slice(1, 1 + n), muri = c.slice(1 + n);
    if (p === 'b' && st.some((s) => scura(s) !== scura(from))) continue;
    const min = minimo(p, from, st, muri);
    if (min && min >= n && min <= n * 2 + 2) return { k: 'raccogli', q: `Raccogli ${n === 1 ? 'la stella' : `le ${n} stelle`} in ${min} ${min === 1 ? 'mossa' : 'mosse'}`, p, from, stelle: st, muri, min, hint: p === 'n' ? 'Il cavallo cambia colore di casa a ogni salto.' : 'Prova a immaginare il percorso prima di muovere.' };
  }
  return stelle(p, Math.max(1, n - 1), 0);
}
const pezzo = (p: string, id: string, n: string, idee: Step[], domande: Step[]): Lezione => ({
  id, n, icona: p, build: (l) => [...(l === 1 ? idee : idee.slice(0, 1)), dove(p, l), stelle(p, l, 0), stelle(p, l + 1, l * 2), some(domande, 1)[0], dove(p, l), stelle(p, l + 1, l * 3), ...(l > 1 ? [stelle(p, l + 2, l * 3)] : [some(domande, 1)[0]])].filter((s, i, a) => a.indexOf(s) === i),
});

const VAL: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };
const NOMI: Record<string, [string, string]> = { p: ['un pedone', 'pedoni'], n: ['un cavallo', 'cavalli'], b: ['un alfiere', 'alfieri'], r: ['una torre', 'torri'], q: ['una donna', 'donne'] };
function bilancia(): Step {
  const mk = () => some(['p', 'p', 'p', 'n', 'b', 'r', 'r', 'q', 'n', 'b'], 2 + Math.floor(Math.random() * 2)).sort();
  let a = mk(), b = mk(); const v = (x: string[]) => x.reduce((s, c) => s + VAL[c], 0);
  while (v(a) === v(b) || a.join() === b.join()) { a = mk(); b = mk(); }
  const say = (x: string[]) => { const c: Record<string, number> = {}; x.forEach((k) => { c[k] = (c[k] ?? 0) + 1; }); return Object.entries(c).map(([k, n]) => (n === 1 ? NOMI[k][0] : `${['', '', 'due', 'tre', 'quattro'][n]} ${NOMI[k][1]}`)).join(' e '); };
  const [best, worst] = v(a) > v(b) ? [a, b] : [b, a];
  return scelta('Che cosa vale di più?', [say(best), say(worst)], `${say(best)}: ${v(best)} punti. ${say(worst)}: ${v(worst)} punti.`.replace(/^./, (c) => c.toUpperCase()));
}
export const FINE_O_NO = ['7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', '7k/6Q1/6K1/8/8/8/8/8 b - - 0 1', 'k7/8/1K6/8/8/8/8/7R b - - 0 1', 'k6R/8/1K6/8/8/8/8/8 b - - 0 1', '6k1/5ppp/8/8/8/8/8/4R1K1 b - - 0 1', '4R1k1/5ppp/8/8/8/8/8/6K1 b - - 0 1', '4R1k1/5pp1/7p/8/8/8/8/6K1 b - - 0 1', '8/8/8/8/8/5k2/5p2/5K2 w - - 0 1', 'k7/P7/1K6/8/8/8/8/8 b - - 0 1', 'r1bqkb1r/pppp1Qpp/2n2n2/4p3/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 0 4', '8/8/8/8/8/6k1/6q1/6K1 w - - 0 1', '8/8/8/8/8/6k1/4q3/7K w - - 0 1'];
const esito = (fen: string): Step => {
  const g = new Chess(fen); const r = g.isCheckmate() ? 0 : g.isStalemate() ? 1 : 2; const chi = g.turn() === 'w' ? 'bianco' : 'nero';
  return { k: 'scelta', q: `Tocca al ${chi}. Che cosa vedi?`, fen, side: 'w', opt: ['Scacco matto', 'Stallo: patta', 'La partita continua'], ok: r, why: r === 0 ? `Il re ${chi} è sotto attacco e non può scappare: matto.` : r === 1 ? `Il re ${chi} non è sotto scacco, ma non ha mosse legali: è patta.` : `Il ${chi} ha ancora mosse legali${g.isCheck() ? ', anche se è sotto scacco' : ''}.` };
};
function quadrato(): Step {
  const f = Math.floor(Math.random() * 8), r = 3 + Math.floor(Math.random() * 3); const F = 'abcdefgh'; const dist = 8 - r;
  let kf = 0, kr = 0; do { kf = Math.floor(Math.random() * 8); kr = 2 + Math.floor(Math.random() * 6); } while (Math.abs(kf - f) < 2 || Math.max(Math.abs(kf - f), 8 - kr) < 2);
  // muove il bianco: il pedone è avanti di un passo quando il re nero parte
  const wins = Math.max(Math.abs(kf - f), 8 - kr) > dist; const wk = f < 4 ? 'h1' : 'a1';
  if (`${F[kf]}${kr}` === wk) return quadrato();
  const rows = Array.from({ length: 8 }, () => Array<string>(8).fill('1')); rows[8 - r][f] = 'P'; rows[8 - kr][kf] = 'k'; rows[7][F.indexOf(wk[0])] = 'K';
  const fen = `${rows.map((x) => x.join('').replace(/1+/g, (s) => String(s.length))).join('/')} w - - 0 1`;
  return scelta('Muove il bianco. Il pedone arriva a promuovere da solo?', wins ? ['Sì, il re non lo raggiunge', 'No, il re lo prende'] : ['No, il re lo prende', 'Sì, il re non lo raggiunge'], wins ? 'Dopo la spinta il re nero è ancora fuori dal quadrato del pedone.' : 'Il re nero entra nel quadrato del pedone e lo raggiunge.', fen);
}
const apertura = (id: string): Lezione => {
  const a = APERTURE.find((o) => o.id === id)!;
  return { id: `t6-${id}`, n: a.n, icona: 'libro', build: (l) => {
    const g = new Chess(); const out: Step[] = l === 1 ? [idea(a.n, a.d, undefined, { side: a.c })] : []; let prevFen: string | null = null, pre: string | undefined;
    a.m.forEach(([san, why], i) => {
      const mine = (i % 2 === 0) === (a.c === 'w'); const before = g.fen(); const m = g.move(san); const uci = m.from + m.to;
      if (!mine) { prevFen = before; pre = uci; return; }
      const oppWhy = i > 0 && l === 1 ? a.m[i - 1][1] : '';
      out.push({ k: 'mossa', q: l === 1 ? `${oppWhy ? `${oppWhy} ` : ''}Gioca la mossa indicata` : `${a.n}: come continui?`, fen: prevFen ?? before, pre: prevFen ? pre : undefined, side: a.c, line: [uci], why, arrow: l === 1, hint: why });
    });
    return out;
  } };
};
const finale = (id: string, lid: string, n: string, extra: Step[] = []): Lezione => {
  const f = FINALI.find((x) => x.id === id)!;
  return { id: lid, n, icona: 'bandiera', build: (l) => [idea(f.n, f.t, f.f, { side: f.f.split(' ')[1] as Color }), ...(l === 1 ? extra : []), { k: 'gioca', q: f.g === 'mate' ? 'Dai scacco matto' : f.g === 'promo' ? 'Promuovi il pedone' : `Tieni la patta per ${(f.k ?? 12) + (l - 1) * 4} mosse`, fen: f.f, side: f.f.split(' ')[1] as Color, goal: f.g, keep: (f.k ?? 12) + (l - 1) * 4, hint: f.t }] };
};
const arma = (theme: string, w: number, base: number, idee: Step[], n?: string): Lezione => ({ id: `t${w}-${theme}`, n: n ?? tema(theme)!.n, icona: 'bersaglio', build: async (l) => [...(l === 1 ? idee : []), ...(await tattiche(theme, l === 1 ? 6 : 8, base, l))] });
const spiega = (theme: string) => idea(tema(theme)!.n, tema(theme)!.d + ' ' + tema(theme)!.hint);

/* ---- i mondi ---- */
const T2: Lezione[] = [
  { id: 't2-scacchiera', n: 'La scacchiera', icona: 'scacchiera', build: (l) => [
    ...(l === 1 ? [idea('64 case, 64 nomi', 'Le colonne vanno da a ad h, le traverse da 1 a 8. Ogni casa ha il nome della sua colonna e della sua traversa.', VUOTA, { marks: { e4: 'luce' } }), idea('Dal verso giusto', 'La casa in basso a destra è sempre chiara. La donna parte sulla casa del suo colore.', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', { marks: { h1: 'luce', d1: 'luce' } })] : []),
    ...tocca(l, 4), colore(), scelta('Come si chiama la casa evidenziata?', ['c6', 'f3', 'c3', 'f6'], 'Colonna c, traversa 6.', VUOTA), ...tocca(l, 3), colore()].map((s) => (s.k === 'scelta' && s.opt.includes('c6') ? { ...s, marks: { c6: 'luce' as Mark } } : s)) },
  pezzo('r', 't2-torre', 'La torre', [idea('La torre', 'Si muove in linea retta, di quante case vuole: avanti, indietro e di lato.', fenPezzo('r', 'd4'), { arrows: [{ from: 'd4', to: 'd8' }, { from: 'd4', to: 'h4' }, { from: 'd4', to: 'd1' }, { from: 'd4', to: 'a4' }] })], [vero('Su una scacchiera vuota la torre controlla sempre 14 case', true, 'In qualunque casa si trovi: 7 sulla colonna e 7 sulla traversa.'), vero('La torre può saltare i pezzi', false, 'Solo il cavallo salta.')]),
  pezzo('b', 't2-alfiere', "L'alfiere", [idea("L'alfiere", 'Si muove in diagonale. Resta per tutta la partita su case dello stesso colore.', fenPezzo('b', 'd4'), { arrows: [{ from: 'd4', to: 'h8' }, { from: 'd4', to: 'a7' }, { from: 'd4', to: 'a1' }, { from: 'd4', to: 'g1' }] })], [vero('Un alfiere su casa chiara può arrivare su una casa scura', false, 'In diagonale il colore non cambia mai.'), vero('Ogni giocatore parte con un alfiere per colore', true, 'Per questo la coppia di alfieri copre tutta la scacchiera.')]),
  pezzo('q', 't2-donna', 'La donna', [idea('La donna', 'Unisce torre e alfiere: linee rette e diagonali. È il pezzo più forte.', fenPezzo('q', 'd4'), { arrows: [{ from: 'd4', to: 'd8' }, { from: 'd4', to: 'h4' }, { from: 'd4', to: 'h8' }, { from: 'd4', to: 'a7' }] })], [vero('La donna può muoversi come un cavallo', false, 'Si muove come torre e alfiere, mai a L.'), vero('Conviene portare fuori la donna alle prime mosse', false, 'Sarebbe attaccata dai pezzi piccoli e perderesti tempo.')]),
  pezzo('k', 't2-re', 'Il re', [idea('Il re', 'Una casa alla volta, in ogni direzione. Non può mai mettersi dove verrebbe catturato.', fenPezzo('k', 'd4'), { marks: Object.fromEntries(mosse('k', 'd4').map((s) => [s, 'luce'])) })], [vero('I due re possono stare su case vicine', false, 'Si darebbero scacco a vicenda: non è permesso.'), vero('In un angolo il re ha solo 3 mosse', true, 'Per questo il matto è più facile sul bordo.')]),
  pezzo('n', 't2-cavallo', 'Il cavallo', [idea('Il cavallo', 'Due case dritto e una di lato: una L. È l\'unico che salta gli altri pezzi.', fenPezzo('n', 'd4'), { marks: Object.fromEntries(mosse('n', 'd4').map((s) => [s, 'luce'])) })], [vero('Dopo ogni mossa il cavallo cambia colore di casa', true, 'Da una casa chiara va sempre su una scura, e viceversa.'), vero('Il cavallo sta bene sul bordo', false, 'In centro controlla 8 case, in un angolo solo 2.')]),
  { id: 't2-pedone', n: 'Il pedone', icona: 'p', build: (l) => { const K = (r: string, t = 'w') => `4k3/${r}/4K3 ${t} - - 0 1`; return [
    ...(l === 1 ? [idea('Il pedone sei tu', 'Avanza di una casa, o di due dalla partenza. Non torna mai indietro.', '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', { arrows: [{ from: 'e2', to: 'e4' }] }), idea('Cattura in diagonale', 'Il pedone prende una casa in avanti, di lato. Se ha un pezzo davanti è bloccato.', K('8/8/8/3p1p2/4P3/8'), { arrows: [{ from: 'e3', to: 'd4', tone: 'ok' }, { from: 'e3', to: 'f4', tone: 'ok' }] })] : []),
    mossa('Avanza il pedone di due case', '4k3/8/8/8/8/8/3P4/4K3 w - - 0 1', 'd2d4', 'Dalla casa di partenza il pedone può fare due passi.'),
    mossa('Cattura il cavallo', '4k3/8/8/3n4/4P3/8/8/4K3 w - - 0 1', 'e4d5', 'Il pedone cattura in diagonale.'),
    vero('Il pedone in e4 può avanzare', false, 'Ha un pedone davanti: è bloccato.', '4k3/8/8/4p3/4P3/8/8/4K3 w - - 0 1'),
    { k: 'casa', q: 'Tocca le due case che controlla il pedone', fen: '4k3/8/8/8/3P4/8/8/4K3 w - - 0 1', ok: ['c5', 'e5'], why: 'Controlla le diagonali in avanti, non la casa davanti.' },
    mossa('Cattura il pezzo più prezioso', '4k3/8/8/2r1n3/3P4/8/8/6K1 w - - 0 1', 'd4c5', 'La torre vale 5, il cavallo 3.'),
    mossa('Promuovi il pedone a donna', '8/2P3k1/8/8/8/8/8/4K3 w - - 0 1', 'c7c8q', 'All\'ultima traversa il pedone diventa un altro pezzo: quasi sempre la donna.'),
    vero('Un pedone può promuovere a cavallo', true, 'Puoi scegliere donna, torre, alfiere o cavallo.')]; } },
];
const T3: Lezione[] = [
  { id: 't3-cattura', n: 'Catturare', icona: 'gioca', build: async (l) => [...(l === 1 ? [idea('Prendi senza farti prendere', 'Prima di catturare guarda se il pezzo è difeso. Se nessuno lo protegge, è gratis.', '4k3/8/8/3p4/8/8/8/3RK3 w - - 0 1', { arrows: [{ from: 'd1', to: 'd5', tone: 'ok' }] })] : []),
    ...some([mossa('Cattura il pedone', '4k3/8/8/3p4/8/8/8/3RK3 w - - 0 1', 'd1d5', 'Nessuno lo difendeva.'), mossa('Cattura il cavallo', '4k3/8/8/6n1/8/8/3B4/4K3 w - - 0 1', 'd2g5', 'La diagonale era libera.'), mossa("Cattura l'alfiere", '4k3/8/2b5/8/3N4/8/8/4K3 w - - 0 1', 'd4c6', 'Un salto a L e il pezzo è tuo.'), mossa('Prendi il pezzo più prezioso', '4k3/8/8/2q1r3/3P4/8/8/6K1 w - - 0 1', 'd4c5', 'La donna vale più di tutto.'), mossa('Un pezzo è difeso, uno no: prendi quello giusto', '4k3/8/3p4/2n5/8/n7/8/R1B3K1 w - - 0 1', 'a1a3', 'Il cavallo in c5 è protetto dal pedone, quello in a3 no.', { alt: ['c1a3'] })], l === 1 ? 4 : 3), ...(await tattiche('pezzo-indifeso', 1 + l, 400, l))] },
  { id: 't3-valore', n: 'Quanto vale?', icona: 'classifica', build: (l) => [...(l === 1 ? [idea('Il valore dei pezzi', 'Pedone 1, cavallo 3, alfiere 3, torre 5, donna 9. Il re non ha prezzo: se lo perdi, hai perso.')] : []), { k: 'coppie', q: 'Abbina ogni pezzo al suo valore', pairs: [['Pedone', '1'], ['Cavallo', '3'], ['Torre', '5'], ['Donna', '9']] }, ...Array.from({ length: 2 + l }, bilancia), scelta('Ti offrono di cambiare la tua torre con un alfiere. Accetti?', ['No, perderei 2 punti', 'Sì, sono pari', 'Sì, ci guadagno'], 'La torre vale 5, l\'alfiere 3.'), scelta('Hai preso una donna e hai perso una torre. Com\'è andata?', ['Bene: +4', 'Pari', 'Male: −4'], '9 meno 5 fa 4 punti a tuo favore.')] },
  { id: 't3-notazione', n: 'Leggere le mosse', icona: 'libro', build: (l) => [...(l === 1 ? [idea('Le mosse si scrivono', 'Prima la lettera del pezzo, poi la casa di arrivo: Cf3 è cavallo in f3. Per il pedone basta la casa: e4.', 'rnbqkbnr/pppppppp/8/8/8/5N2/PPPPPPPP/RNBQKB1R b KQkq - 1 1', { arrows: [{ from: 'g1', to: 'f3' }] })] : []),
    { k: 'coppie', q: 'Abbina lettera e pezzo', pairs: [['R', 'Re'], ['D', 'Donna'], ['T', 'Torre'], ['A', 'Alfiere'], ['C', 'Cavallo']] }, mossa('Gioca Cf3', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'g1f3', 'Cavallo in f3.'), scelta('Che cosa vuol dire Dxd5?', ['La donna cattura in d5', 'La donna difende d5', 'Due donne in d5'], 'La x indica una cattura.'), mossa('Gioca d4', 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', 'd2d4', 'Senza lettera muove un pedone.'), scelta('Che cosa vuol dire Th8#?', ['Torre in h8, scacco matto', 'Torre in h8, scacco', 'Torre in h8, patta'], 'Il + indica lo scacco, # il matto.'), mossa('Gioca Ac4', 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', 'f1c4', 'Alfiere in c4.'), scelta('Come si scrive l\'arrocco corto?', ['O-O', 'O-O-O', 'Rg1'], 'Due O per l\'arrocco corto, tre per quello lungo.'), ...tocca(l, l)] },
  { id: 't3-scacco', n: 'Scacco!', icona: 'lampo', build: (l) => [...(l === 1 ? [idea('Scacco', 'Quando attacchi il re, dai scacco. L\'avversario deve rimediare subito.', '4k3/8/8/8/8/8/8/4R1K1 b - - 0 1', { arrows: [{ from: 'e1', to: 'e8', tone: 'no' }] })] : []),
    ...some([mossa('Dai scacco con la torre', '4k3/8/8/8/8/8/8/R5K1 w - - 0 1', 'a1a8', 'La torre punta il re lungo una linea aperta.', { any: 'scacco' }), mossa('Dai scacco con il cavallo', '4k3/8/8/8/2N5/8/8/4K3 w - - 0 1', 'c4d6', 'Da d6 il cavallo colpisce e8.', { any: 'scacco' }), mossa("Dai scacco con l'alfiere", '4k3/3p4/8/8/8/8/4B3/4K3 w - - 0 1', 'e2h5', 'In diagonale, da h5 a e8.', { any: 'scacco' }), mossa('Dai scacco con la donna', '4k3/ppp2ppp/8/8/8/8/3Q4/4K3 w - - 0 1', 'd2e2', 'La colonna e è aperta: il re è sotto tiro.', { any: 'scacco' }), mossa('Dai scacco con il pedone', '8/3k4/8/2P1P3/8/8/8/4K3 w - - 0 1', 'e5e6', 'Anche un pedone può dare scacco.', { any: 'scacco' })], 4), vero('Se sei sotto scacco puoi ignorarlo', false, 'Devi pararlo subito: è una regola.'), ...(l > 1 ? [vero('Uno scacco è sempre una buona mossa', false, 'A volte aiuta l\'avversario a sviluppare o a mettere il re al sicuro.')] : []), { k: 'casa', q: 'Quale pezzo dà scacco? Toccalo', fen: 'r3k3/8/8/1b6/7b/8/8/4K2R w - - 0 1', ok: ['h4'], why: 'L\'alfiere in h4 attacca e1 lungo la diagonale.' }] },
  { id: 't3-parare', n: 'Parare lo scacco', icona: 'scudo', build: (l) => [...(l === 1 ? [idea('Tre modi per salvarsi', 'Puoi spostare il re, coprirlo con un pezzo o catturare chi dà scacco.', '4k3/8/8/8/8/8/3B4/r3K3 w - - 0 1', { arrows: [{ from: 'a1', to: 'e1', tone: 'no' }, { from: 'd2', to: 'c1', tone: 'ok' }] })] : []),
    { k: 'casa', q: 'Tocca tutte le case dove il re può scappare', fen: '4k3/8/8/8/4r3/8/8/4K3 w - - 0 1', ok: ['d1', 'd2', 'f1', 'f2'], why: 'La colonna e è controllata dalla torre.' }, mossa("Copri il re con l'alfiere", '4k3/8/8/8/8/8/3B4/r2K4 w - - 0 1', 'd2c1', "L'alfiere si mette in mezzo e il re lo difende."), mossa('Cattura il pezzo che dà scacco', '4k3/8/8/4r3/8/2B5/8/4K3 w - - 0 1', 'c3e5', 'Sparito il pezzo, sparito lo scacco.'), mossa('Il re può catturare: fallo', '4k3/8/8/8/8/8/4r3/4K3 w - - 0 1', 'e1e2', 'La torre non era difesa.'), scelta('Il cavallo dà scacco. Puoi coprire il re?', ['No, il cavallo salta', 'Sì, con un pedone', 'Sì, con la donna'], 'Contro il cavallo si può solo muovere il re o catturarlo.', '4k3/8/8/8/8/5n2/3P1P2/3QK3 w - - 0 1'), mossa('Cattura il cavallo che dà scacco', '4k3/8/8/8/8/5n2/3P1P2/3QK3 w - - 0 1', 'd1f3', 'La donna lo prende gratis.')] },
  { id: 't3-matto', n: 'Scacco matto', icona: 'corona', build: async (l) => [...(l === 1 ? [idea('Matto', 'Il re è sotto scacco e non c\'è modo di salvarlo. La partita finisce qui.', '4R1k1/5ppp/8/8/8/8/8/6K1 b - - 0 1', { arrows: [{ from: 'e8', to: 'g8', tone: 'no' }] })] : []), mossa('Dai scacco matto', '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', 'a1a8', 'I pedoni chiudono la fuga al loro re.', { any: 'matto' }), mossa('Dai scacco matto', '7k/8/5KQ1/8/8/8/8/8 w - - 0 1', 'g6g7', 'La donna è protetta dal re.', { any: 'matto' }), ...(await tattiche('matto-in-1', 4 + l, 400, l))] },
  { id: 't3-stallo', n: 'Matto o stallo?', icona: 'aiuto', build: (l) => [...(l === 1 ? [idea('Stallo', 'Se chi deve muovere non è sotto scacco ma non ha mosse legali, è patta. Attento quando stai vincendo!', '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')] : []), ...some(FINE_O_NO, 5 + l).map(esito), mossa('Vinci senza fare stallo', '7k/8/5KQ1/8/8/8/8/8 w - - 0 1', 'g6g7', 'Matto. Con altre mosse il re nero resterebbe senza mosse: stallo.', { any: 'matto' })] },
  { id: 't3-speciali', n: 'Mosse speciali', icona: 'stella', build: (l) => [...(l === 1 ? [idea("L'arrocco", 'Il re fa due passi verso la torre e la torre lo scavalca. Mette il re al sicuro in una mossa sola.', '4k3/8/8/8/8/8/5PPP/4K2R w K - 0 1', { arrows: [{ from: 'e1', to: 'g1', tone: 'ok' }] }), idea('En passant', 'Se un pedone avversario fa due passi e si ferma accanto al tuo, puoi prenderlo come se ne avesse fatto uno. Solo subito dopo.', '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', { arrows: [{ from: 'e5', to: 'd6', tone: 'ok' }] })] : []),
    mossa('Arrocca corto', '4k3/8/8/8/8/8/5PPP/4K2R w K - 0 1', 'e1g1', 'Muovi il re di due case: la torre si sposta da sola.'), mossa('Prendi en passant', '4k3/8/8/2Pp4/8/8/8/4K3 w - d6 0 1', 'c5d6', 'Il pedone nero sparisce anche se arrivi dietro di lui.'), mossa('Arrocca lungo, col nero', 'r3k3/ppp5/8/8/8/8/8/4K3 b q - 0 1', 'e8c8', 'Anche qui il re fa due passi.'), scelta('Il re è sotto scacco. Puoi arroccare?', ['No, mai sotto scacco', 'Sì, è un modo per salvarsi'], 'Non si arrocca sotto scacco, né passando su una casa attaccata.', '4r1k1/8/8/8/8/8/5PPP/4K2R w K - 0 1'), scelta('Il re si è già mosso ed è tornato in e1. Puoi arroccare?', ['No', 'Sì'], 'Se il re o quella torre si sono mossi, il diritto è perso.'), mossa('Promuovi e vinci la donna', '8/2q1P1k1/8/8/8/8/8/4K3 w - - 0 1', 'e7e8n g7f7 e8c7', 'Il cavallo dà scacco e attacca la donna: a volte è meglio della donna.')] },
];
const T4: Lezione[] = [
  arma('pezzo-indifeso', 4, 550, [idea('La domanda da farsi sempre', 'Dopo ogni mossa avversaria chiediti: che cosa ha lasciato senza difesa? E io?')], 'Pezzi indifesi'),
  { id: 't4-minacce', n: 'Vedere le minacce', icona: 'occhio', build: async (l) => [...(l === 1 ? [idea('Che cosa vuole fare?', 'Prima di giocare immagina che tocchi di nuovo all\'avversario. Se trovi una sua mossa forte, quella è la minaccia.')] : []),
    { k: 'casa', q: 'Il bianco minaccia matto. In quale casa?', fen: 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3', side: 'b', ok: ['f7'], why: 'Donna e alfiere puntano entrambi f7, difeso solo dal re.' }, mossa('Ferma il matto in f7', 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3', 'g7g6', 'Scacci la donna e intanto difendi.', { alt: ['d8e7', 'd8f6', 'g8h6'], hint: 'Difendi f7 con la donna, o caccia via quella bianca.' }), { k: 'casa', q: 'Dove vuole dare matto la torre bianca?', fen: '6k1/5ppp/8/8/8/8/r4PPP/1R4K1 b - - 0 1', side: 'b', ok: ['b8'], why: 'Sull\'ultima traversa il re nero non ha uscite.' }, mossa('Dai aria al tuo re', '6k1/5ppp/8/8/8/8/r4PPP/1R4K1 b - - 0 1', 'h7h6', 'Una casa di fuga evita il matto sull\'ultima traversa.', { alt: ['h7h5', 'g7g6', 'g7g5', 'f7f6', 'f7f5', 'a2a8', 'g8f8'] }), ...(await tattiche('difesa', 1 + l, 600, l))] },
  { id: 't4-scambi', n: 'Contare gli scambi', icona: 'grafico', build: async (l) => [...(l === 1 ? [idea('Attaccanti e difensori', 'Su una casa contano quanti la attaccano e quanti la difendono. E conta anche il valore di chi prende per primo.')] : []),
    scelta('Quanti pezzi bianchi attaccano d5?', ['4', '3', '2'], 'I pedoni c4 ed e4, il cavallo c3 e la donna d1.', '3rk3/8/2p1p3/3p4/2P1P3/2N5/8/3QK3 w - - 0 1'), scelta('Quanti pezzi neri difendono d5?', ['3', '2', '1'], 'I pedoni c6 ed e6 e la torre d8.', '3rk3/8/2p1p3/3p4/2P1P3/2N5/8/3QK3 w - - 0 1'), scelta('Conviene Cxd5?', ['No: do un cavallo per due pedoni', 'Sì: guadagno un pedone'], 'Cxd5 cxd5 Txd5: 3 punti dati, 2 ricevuti.', '4k3/8/2p5/3p4/8/2N5/8/3RK3 w - - 0 1'), scelta('Conviene Cxd5?', ['Sì: vinco un cavallo', 'No: è difeso'], 'Cxd5 Cxd5 Txd5: due cavalli presi, uno dato.', '4k3/8/5n2/3n4/8/2N5/8/3RK3 w - - 0 1'), ...(await tattiche('pezzo-indifeso', 2 + l, 700, l))] },
  { id: 't4-matto-1', n: 'Matto in una', icona: 'corona', build: async (l) => tattiche('matto-in-1', 8, 620, l) },
  { id: 't4-principi', n: 'Iniziare bene', icona: 'libro', build: () => [idea('Le tre regole d\'inizio', 'Occupa il centro, porta fuori cavalli e alfieri, arrocca presto.', 'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4', { marks: { e4: 'luce', d4: 'luce', e5: 'luce', d5: 'luce' } }), ...some([
    scelta('Qual è la prima mossa migliore?', ['e4', 'h4', 'a3', 'f3'], 'Occupa il centro e apre la strada ad alfiere e donna.', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'), mossa('Metti il re al sicuro', 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/3P1N2/PPP2PPP/RNBQK2R w KQkq - 1 5', 'e1g1', 'Arrocco: re protetto e torre pronta.'), scelta('Il cavallo parte da g1. Dove sta meglio?', ['f3', 'h3', 'e2'], 'Da f3 controlla il centro.', 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2'), vero('È bene muovere più volte lo stesso pezzo in apertura', false, 'Ogni mossa dovrebbe portare in gioco un pezzo nuovo.'), vero('Conviene arroccare entro le prime dieci mosse', true, 'Un re al centro è un bersaglio facile.'), scelta('Hai già sviluppato i pezzi. Dove mettere le torri?', ['Sulle colonne aperte', 'Negli angoli', 'Davanti ai pedoni'], 'Una torre lavora dove non ci sono pedoni a bloccarla.'), vero('Portare fuori subito la donna fa guadagnare tempo', false, 'La donna viene attaccata e deve scappare.')], 6)] },
  finale('torri', 't4-scala', 'Il matto a scala', [vero('Con due torri serve l\'aiuto del re per dare matto', false, 'Le due torri bastano: una chiude, l\'altra dà scacco.')]),
];
const T5: Lezione[] = [
  arma('forchetta', 5, 650, [idea('Forchetta', 'Un pezzo, due bersagli. Il cavallo è il maestro di questo colpo.', 'r3k3/2N5/8/8/8/8/8/4K3 b - - 0 1', { arrows: [{ from: 'c7', to: 'e8', tone: 'no' }, { from: 'c7', to: 'a8', tone: 'no' }] }), mossa('Attacca re e torre insieme', 'r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', 'b5c7 e8d7 c7a8', 'Il re deve scappare e la torre è tua.'), mossa('Forchetta di pedone', '4k3/8/8/2n1b3/8/3P4/8/4K3 w - - 0 1', 'd3d4', 'Un pedone attacca due pezzi: uno lo perdono.')]),
  arma('inchiodatura', 5, 650, [idea('Inchiodatura', 'Il cavallo in c6 non può muoversi: scoprirebbe il re.', '4k3/8/2n5/1B6/8/8/8/4K3 b - - 0 1', { arrows: [{ from: 'b5', to: 'e8', tone: 'no' }] }), mossa('Inchioda la torre al re', '4k3/8/2r5/8/8/3B4/8/4K3 w - - 0 1', 'd3b5', 'La torre non può scappare: vinci qualità.')]),
  arma('infilata', 5, 700, [idea('Infilata', 'Come l\'inchiodatura, ma davanti c\'è il pezzo più prezioso: deve spostarsi e tu prendi quello dietro.', '4q3/8/8/4k3/8/8/6P1/4R1K1 b - - 0 1', { arrows: [{ from: 'e1', to: 'e8', tone: 'no' }] }), mossa('Infila re e donna', '4q3/8/8/4k3/8/8/6P1/R5K1 w - - 0 1', 'a1e1 e5d6 e1e8', 'Il re si sposta e la donna resta sola.')]),
  arma('scoperta', 5, 750, [idea('Scoperta', 'Il pezzo davanti si muove e fa una minaccia; quello dietro ne fa un\'altra.', '4k3/8/8/8/4N1q1/8/8/4R2K w - - 0 1', { arrows: [{ from: 'e1', to: 'e8' }, { from: 'e4', to: 'f6', tone: 'ok' }] }), mossa('Scopri lo scacco e attacca la donna', '4k3/8/8/8/4N1q1/8/8/4R2K w - - 0 1', 'e4f6 e8f7 f6g4', 'Doppia minaccia: il re deve muoversi e la donna cade.', { alt: ['e4f2'] })]),
  arma('ultima-traversa', 5, 600, [idea('Ultima traversa', 'Tre pedoni davanti al re sembrano una protezione, ma sul fondo diventano una gabbia.', '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', { arrows: [{ from: 'a1', to: 'a8', tone: 'no' }] }), mossa('Entra sul fondo', '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', 'a1a8', 'Matto: nessuno difende la traversa.', { any: 'matto' })]),
  arma('doppio-scacco', 5, 800, [spiega('doppio-scacco')]),
  arma('pezzo-intrappolato', 5, 850, [spiega('pezzo-intrappolato')], 'In trappola'),
];
const T6: Lezione[] = APERTURE.map((a) => apertura(a.id));
const T7: Lezione[] = [
  finale('donna', 't7-donna', 'Matto con la donna', [vero('La donna può dare matto da sola, senza il re', false, 'Serve il re a togliere le ultime case.')]),
  finale('torre', 't7-torre', 'Matto con la torre'),
  { id: 't7-quadrato', n: 'La regola del quadrato', icona: 'scacchiera', build: (l) => [...(l === 1 ? [idea('Il quadrato del pedone', 'Disegna un quadrato dal pedone fino all\'ultima traversa. Se il re avversario ci entra quando tocca a lui, prende il pedone.', '8/8/8/8/2P4k/8/8/K7 w - - 0 1', { marks: { c4: 'luce', g4: 'luce', c8: 'luce', g8: 'luce' } })] : []), ...Array.from({ length: 6 + l }, quadrato)] },
  finale('pedone', 't7-pedone', 'Re e pedone'),
  finale('opposizione', 't7-opposizione', "L'opposizione", [idea("L'opposizione", 'Due re uno di fronte all\'altro con una casa in mezzo: chi deve muovere cede il passo.', '8/8/4k3/8/4K3/8/8/8 w - - 0 1', { arrows: [{ from: 'e6', to: 'e5', tone: 'no' }, { from: 'e4', to: 'e5', tone: 'ok' }] })]),
  arma('finale-pedoni', 7, 800, [spiega('finale-pedoni')]),
  finale('lucena', 't7-lucena', 'Il ponte di Lucena'), finale('philidor', 't7-philidor', 'Il muro di Philidor'),
  arma('finale-torre', 7, 850, [spiega('finale-torre')]), arma('promozione', 7, 850, [spiega('promozione')]),
];
const T8: Lezione[] = [
  arma('matto-in-2', 8, 900, [spiega('matto-in-2')]), arma('sacrificio', 8, 1050, [spiega('sacrificio')]), arma('attacco-al-re', 8, 1050, [spiega('attacco-al-re')]), arma('deviazione', 8, 1100, [spiega('deviazione')]), arma('adescamento', 8, 1100, [spiega('adescamento')]),
  arma('mossa-intermedia', 8, 1150, [spiega('mossa-intermedia')]), arma('raggi-x', 8, 1150, [spiega('raggi-x')]), arma('difesa', 8, 1100, [spiega('difesa')]), arma('matto-affogato', 8, 900, [spiega('matto-affogato')]), arma('mossa-tranquilla', 8, 1200, [spiega('mossa-tranquilla')]), arma('zugzwang', 8, 1200, [spiega('zugzwang')]), arma('matto-in-3', 8, 1250, [spiega('matto-in-3')]),
];
/** Esame: dieci domande prese da tutte le lezioni del mondo. Tre errori e si ricomincia. */
const esame = (w: number, l: Lezione[], n: string): Lezione => ({ id: `t${w}-esame`, n, icona: 'corona', build: async (lv) => {
  const sets = await Promise.all(mescola(l).slice(0, 10).map(async (x) => (await x.build(lv)).filter((s) => s.k !== 'idea' && s.k !== 'gioca').map((s) => (s.k === 'mossa' ? { ...s, arrow: false } : s))));
  const out: Step[] = []; for (let i = 0; out.length < 10 && i < 12; i++) for (const s of sets) { if (out.length >= 10) break; const c = mescola(s.filter((q) => !out.includes(q))); if (c[0]) out.push(c[0]); }
  return mescola(out);
} });
const mondo = (n: number, t: string, s: string, colore: string, l: Lezione[]): Mondo => ({ n, t, s, colore, lezioni: [...l, esame(n, l, n === 8 ? 'La promozione' : 'Esame')] });
export const MONDI: Mondo[] = [
  mondo(2, 'I primi passi', 'Scacchiera e pezzi', 'menta', T2), mondo(3, 'Le regole', 'Scacco, matto e mosse speciali', 'cielo', T3), mondo(4, 'Occhi aperti', 'Minacce, scambi e buon inizio', 'indaco', T4),
  mondo(5, "L'arsenale", 'I colpi tattici', 'rosa', T5), mondo(6, 'Le aperture', 'Otto repertori spiegati', 'viola', T6), mondo(7, 'Il finale', 'Quando restano pochi pezzi', 'corallo', T7), mondo(8, 'Ultima traversa', 'Combinazioni da maestro', 'oro', T8),
];
export const LEZIONI = MONDI.flatMap((m) => m.lezioni.map((l) => ({ ...l, mondo: m })));
export const trovaLezione = (id: string) => LEZIONI.find((l) => l.id === id);
export type Stato = Record<string, { level: number; best: number }>;
/** Una lezione è aperta se il mondo è già sbloccato, oppure se è superata quella prima. */
export function aperta(id: string, st: Stato, start: number): boolean {
  const i = LEZIONI.findIndex((l) => l.id === id); const l = LEZIONI[i];
  if (!l) return false;
  if (l.mondo.n < start || (st[id]?.level ?? 0) > 0 || i === 0) return true;
  const first = l.mondo.lezioni[0].id === id;
  return first ? l.mondo.n === start : (st[LEZIONI[i - 1].id]?.level ?? 0) > 0;
}
/** La prossima lezione da fare. */
export const prossima = (st: Stato, start: number) => LEZIONI.find((l) => l.mondo.n >= start && (st[l.id]?.level ?? 0) === 0) ?? LEZIONI.find((l) => (st[l.id]?.level ?? 0) === 0) ?? LEZIONI.find((l) => (st[l.id]?.level ?? 0) < 3) ?? LEZIONI[0];
