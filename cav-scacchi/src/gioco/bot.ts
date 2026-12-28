// Personaggi da sfidare. La forza è indicativa: Stockfish propone le mosse, il personaggio sceglie secondo livello e carattere.
import { Chess } from 'chess.js';
import { fromUci } from '../../supabase/functions/_shared/rules.ts';
import { analyse } from '../lib/motore.ts';

export type Stile = 'attacco' | 'solido' | 'equilibrato';
export interface Bot { id: string; n: string; elo: number; stile: Stile; d: string; ciao: string; vince: string; perde: string; segno: string; colore: string }
export const BOT: Bot[] = [
  { id: 'argo', n: 'Argo', elo: 400, stile: 'equilibrato', d: 'Il cane di Ulisse. Fedele, ma sposta i pezzi un po\' a caso.', ciao: 'Bau! Giochiamo?', vince: 'Bau bau! Ho vinto io?', perde: 'Sei il mio umano preferito.', segno: 'M5 9l3-5 4 3 4-3 3 5v6c0 3-3 5-7 5s-7-2-7-5zM9.500 12h.01M14.500 12h.01M12 15v1.500', colore: 'menta' },
  { id: 'icaro', n: 'Icaro', elo: 600, stile: 'attacco', d: 'Vola subito all\'attacco e spesso si brucia le ali.', ciao: 'Più in alto, sempre più in alto!', vince: 'Il sole è mio!', perde: 'Forse volavo troppo in alto…', segno: 'M12 20V9M12 9C10 5 6 4 3 5c0 5 3 9 9 9M12 9c2-4 6-5 9-4 0 5-3 9-9 9', colore: 'corallo' },
  { id: 'paride', n: 'Paride', elo: 800, stile: 'equilibrato', d: 'Sceglie le mosse belle, non sempre quelle giuste.', ciao: 'Alla più bella… mossa!', vince: 'Che eleganza, vero?', perde: 'Ho scelto male. Di nuovo.', segno: 'M12 8c-4-3-8 0-7 5 .8 4 4 7 7 6 3 1 6.200-2 7-6 1-5-3-8-7-5zM12 8c0-2 1-4 3-4.500', colore: 'rosa' },
  { id: 'penelope', n: 'Penelope', elo: 1000, stile: 'solido', d: 'Paziente. Tesse la tela e aspetta il tuo errore.', ciao: 'Ho tutto il tempo del mondo.', vince: 'La tela è finita.', perde: 'Stanotte disfo tutto e ricomincio.', segno: 'M5 5h14M5 19h14M7 5v14M12 5v14M17 5v14M5 10h14M5 14h14', colore: 'viola' },
  { id: 'ettore', n: 'Ettore', elo: 1200, stile: 'solido', d: 'Difende le mura fino all\'ultimo pedone.', ciao: 'Troia non cadrà oggi.', vince: 'Le mura hanno retto.', perde: 'Hai combattuto con onore.', segno: 'M4 20V8h3v3h3V8h4v3h3V8h3v12zM10 20v-4a2 2 0 0 1 4 0v4', colore: 'cielo' },
  { id: 'medea', n: 'Medea', elo: 1450, stile: 'attacco', d: 'Prepara trappole avvelenate. Controlla ogni regalo.', ciao: 'Accetti un pedone in dono?', vince: 'Il veleno ha fatto effetto.', perde: 'Conoscevi l\'antidoto.', segno: 'M9 4h6M10 4v5l-5 8a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-8V4M8 14h8', colore: 'menta' },
  { id: 'ulisse', n: 'Ulisse', elo: 1700, stile: 'equilibrato', d: 'Astuto. Il suo cavallo nasconde sempre qualcosa.', ciao: 'Un cavallo per te. È un regalo.', vince: 'Itaca è più vicina.', perde: 'Nessuno mi ha battuto. Nessuno!', segno: 'M4 15h16l-3 5H7zM12 15V4M12 4c4 1 6 4 6 8h-6', colore: 'indaco' },
  { id: 'achille', n: 'Achille', elo: 1950, stile: 'attacco', d: 'Travolgente in attacco. Un punto debole però ce l\'ha.', ciao: 'Mirerai al tallone, immagino.', vince: 'Nessuna freccia, oggi.', perde: 'Il tallone. Sempre il tallone.', segno: 'M5 19L17 7M17 7l-5-1 7-3-3 7zM5 19l3 .5M5 19l-.5-3', colore: 'corallo' },
  { id: 'cassandra', n: 'Cassandra', elo: 2200, stile: 'solido', d: 'Vede il futuro della partita. Non crederle è un errore.', ciao: 'So già come va a finire.', vince: 'Te l\'avevo detto.', perde: 'Questo non l\'avevo previsto.', segno: 'M3 12c2.500-4.500 5.500-6.500 9-6.500s6.500 2 9 6.500c-2.500 4.500-5.500 6.500-9 6.500S5.500 16.500 3 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6M12 2v1.500M5 4l1 1.300M19 4l-1 1.300', colore: 'viola' },
  { id: 'atena', n: 'Atena', elo: 2600, stile: 'equilibrato', d: 'La dea della strategia. Batterla vale l\'Olimpo.', ciao: 'Mostrami la tua sapienza.', vince: 'La saggezza richiede tempo.', perde: 'Oggi siedi tra gli dei.', segno: 'M6 5l3 2h6l3-2v8a6 6 0 0 1-12 0zM9.500 11h.01M14.500 11h.01M12 12.500l-1 1.500h2zM9 20h6', colore: 'oro' },
];
export const trovaBot = (id: string) => BOT.find((b) => b.id === id);
export const nomeAvversario = (o: string) => trovaBot(o.replace(/^bot-/, ''))?.n ?? ({ maestro: 'Camillo', 'su-misura': 'Partita su misura', amico: 'Due giocatori' } as Record<string, string>)[o] ?? o;

const lerp = (x: number, pts: [number, number][]) => { for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const [a, b] = pts[i - 1], [c, d] = pts[i]; return b + ((Math.max(x, a) - a) / (c - a)) * (d - b); } return pts[pts.length - 1][1]; };

export interface Candidata { uci: string; san: string; cp: number; pv: string[] }
/** Le mosse che un giocatore di quel livello prenderebbe in considerazione, con la probabilità di sceglierle. */
export async function candidate(fen: string, elo: number, stile: Stile, rnd = Math.random): Promise<{ scelta: Candidata; altre: Candidata[] }> {
  const g = new Chess(fen); const legal = g.moves({ verbose: true });
  const toC = (u: string, cp: number, pv: string[]): Candidata => ({ uci: u, san: legal.find((m) => m.from + m.to + (m.promotion ?? '') === u)?.san ?? u, cp, pv });
  const caso = () => { const m = legal[Math.floor(rnd() * legal.length)]; return toC(m.from + m.to + (m.promotion ?? ''), 0, []); };
  const strong = elo >= 2400;
  const lines = await analyse(fen, { lines: strong ? 3 : elo >= 1600 ? 5 : 10, depth: Math.round(lerp(elo, [[400, 3], [1000, 6], [1600, 9], [2000, 12], [2600, 17]])), ms: Math.round(lerp(elo, [[400, 150], [1600, 400], [2600, 1400]])) });
  const cand = lines.map((l) => toC(l.uci[0], l.cp, l.uci));
  if (!cand.length) { const cat = legal.filter((m) => m.captured); const m = cat.length && rnd() < 0.7 ? cat[Math.floor(rnd() * cat.length)] : null; const c = m ? toC(m.from + m.to + (m.promotion ?? ''), 0, []) : caso(); return { scelta: c, altre: [c] }; }
  if (strong) return { scelta: cand[0], altre: cand };
  if (cand[0].cp > 19980 && rnd() > lerp(elo, [[400, 0.45], [800, 0.15], [1200, 0]])) return { scelta: cand[0], altre: cand };
  if (rnd() < lerp(elo, [[400, 0.32], [600, 0.2], [800, 0.1], [1000, 0.04], [1200, 0]])) return { scelta: caso(), altre: cand };
  const T = lerp(elo, [[400, 230], [800, 120], [1200, 60], [1600, 28], [2000, 14], [2400, 6]]);
  const w = cand.map((c) => {
    const m = legal.find((x) => x.from + x.to + (x.promotion ?? '') === c.uci); let bonus = 0;
    if (stile === 'attacco' && m && (m.captured || /[+#]/.test(m.san))) bonus = 35;
    if (stile === 'solido' && m && (m.san.startsWith('O-O') || m.piece === 'p')) bonus = 20;
    return Math.exp(-(Math.min(1200, cand[0].cp - c.cp) - bonus) / T);
  });
  let r = rnd() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < w.length; i++) { r -= w[i]; if (r <= 0) return { scelta: cand[i], altre: cand }; }
  return { scelta: cand[0], altre: cand };
}
export const inSan = (fen: string, pv: string[], n = 5): string[] => { const g = new Chess(fen); const out: string[] = []; for (const u of pv.slice(0, n)) { try { out.push(g.move(fromUci(u)).san); } catch { break; } } return out; };
