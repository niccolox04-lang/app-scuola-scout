import type { Checks, Color, Variant } from '../../supabase/functions/_shared/rules.ts';
export type { Checks, Color, Variant };
export type Category = 'lampo' | 'rapida' | 'giorni' | 'tattiche';
export interface Rating { rating: number; games: number; wins: number; draws: number; losses: number; peak: number }
export interface Mission { code: string; goal: number; xp: number; done: boolean; value: number }
export interface Me {
  id: string; nickname: string | null; year: number | null; section: string | null; staff: boolean; piece: PieceType; color: string;
  goal: number; startWorld: number; inRankings: boolean; admin: boolean; notice: string | null; xp: number; streak: number; streakToday: boolean; streakBest: number; freezes: number;
  ratings: Record<Category, Rating>; today: { xp: number; daily: boolean }; missions: Mission[]; week: { day: string; xp: number }[]; badges: string[];
}
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export interface Card { id?: string; nickname: string | null; piece?: PieceType; color?: string; class?: string | null; rating?: number; online?: boolean }
export interface GameState {
  id: string; me: string; color: Color; white: Card; black: Card; variant: Variant; tc: string; category: Category; days: number | null; rated: boolean;
  fenStart: string; fen: string; moves: string[]; sans: string[]; ply: number; checks: Checks; whiteMs: number | null; blackMs: number | null; elapsedMs: number; leftMs: number;
  status: 'active' | 'finished'; result: string | null; reason: string | null; tournament: string | null; drawOffer: 'me' | 'other' | null; rematchOffer: 'me' | 'other' | null;
  rematchId: string | null; delta: number | null; reactions: { id: number; mine: boolean; code: string }[];
}
export interface GameRow {
  id: string; color: Color; opponent: Card; variant: Variant; tc: string; category: Category; days: number | null; rated: boolean; fen: string; ply: number; lastMove: string | null;
  myTurn: boolean; leftMs: number; status: string; result: string | null; reason: string | null; outcome: 'win' | 'loss' | 'draw' | null; delta: number | null; at: string;
}
export interface Challenge { id: string; from?: Card; to?: Card | null; tc: string; variant: Variant; rated: boolean; color?: 'w' | 'b' | 'r' }
export interface TournamentRow { id: string; name: string; tc: string; startsAt: string; endsAt: string; players: number; joined: boolean }
/** Partite a giorni in cerca di avversario. */
export interface Attesa { tc: string; variant: Variant; rated: boolean; n?: number }
export interface Lobby { online: number; searching: number; games: GameRow[]; incoming: Challenge[]; outgoing: Challenge[]; board: Challenge[]; tournaments: TournamentRow[] }
