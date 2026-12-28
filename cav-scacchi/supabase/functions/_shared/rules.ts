// Regole di gioco condivise da app, Edge Function e test. Nessuna dipendenza dall'ambiente.
import { Chess } from 'chess.js';

export type Color = 'w' | 'b';
export type Variant = 'classica' | 'collina' | 'tre-scacchi' | 'pedoni' | 'cavalli';
export type Result = '1-0' | '0-1' | '1/2-1/2';
export interface Checks { w: number; b: number }
export interface End { result: Result; reason: string }
export interface Position { fenStart: string; moves: string[]; variant: Variant; checks: Checks }
export interface Played { uci: string; san: string; fen: string; checks: Checks; end: End | null }

const HILL = ['d4', 'e4', 'd5', 'e5'];
export const UCI = /^[a-h][1-8][a-h][1-8][qrbn]?$/;

export const fromUci = (u: string) => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });

/** Rigioca la partita dall'inizio: serve anche per riconoscere la ripetizione. */
export function replay(fenStart: string, moves: string[]): Chess {
  const g = new Chess(fenStart);
  for (const m of moves) g.move(fromUci(m));
  return g;
}

export function endOf(g: Chess, variant: Variant, checks: Checks): End | null {
  const loser = g.turn();
  const win = (reason: string): End => ({ result: loser === 'w' ? '0-1' : '1-0', reason });
  if (g.isCheckmate()) return win('matto');
  const mover: Color = loser === 'w' ? 'b' : 'w';
  if (variant === 'collina' && HILL.some((s) => { const p = g.get(s as 'd4'); return p?.type === 'k' && p.color === mover; })) return win('collina');
  if (variant === 'tre-scacchi' && checks[mover] >= 3) return win('tre-scacchi');
  const draw = (reason: string): End => ({ result: '1/2-1/2', reason });
  if (g.isStalemate()) return draw('stallo');
  if (g.isThreefoldRepetition()) return draw('ripetizione');
  if (variant !== 'collina' && g.isInsufficientMaterial()) return draw('materiale');
  if (g.isDrawByFiftyMoves()) return draw('cinquanta');
  return null;
}

/** Applica una mossa. Restituisce null se non è legale. */
export function playMove(p: Position, uci: string): Played | null {
  if (!UCI.test(uci)) return null;
  const g = replay(p.fenStart, p.moves);
  if (endOf(g, p.variant, p.checks)) return null;
  const mover = g.turn() as Color;
  let m;
  try { m = g.move(fromUci(uci)); } catch { return null; }
  if (!m) return null;
  const checks = { ...p.checks };
  if (g.isCheck()) checks[mover] += 1;
  return { uci: m.from + m.to + (m.promotion ?? ''), san: m.san, fen: g.fen(), checks, end: endOf(g, p.variant, checks) };
}
