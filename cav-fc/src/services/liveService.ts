import type { SupabaseClient } from '@supabase/supabase-js';
import { rpc } from './rpc';

export type ReactionCode = 'applause' | 'fire' | 'wow' | 'sad';

export interface CenterEvent {
  id: string; minute: number | null; kind: string; player: string | null; related: string | null;
  reactions: Partial<Record<ReactionCode, number>>; mine: ReactionCode | null;
}
export interface CenterSquadPlayer {
  player_id: string; name: string; number: number | null; role: string | null; starter: boolean; on_field: boolean;
}
export interface MatchCenter {
  status: string; half: number | null; phase_started_at: string | null; server_now: string;
  events: CenterEvent[];
  squad: CenterSquadPlayer[];
  callups: Array<{ name: string; number: number | null; available: boolean }>;
  stats: Array<{ key: string; cavour: number; opponent: number }>;
  can_manage: boolean;
}

export const STAT_LABEL: Record<string, string> = {
  possession: 'Possesso palla (%)', shots: 'Tiri', shots_on: 'Tiri in porta', corners: 'Calci d’angolo', fouls: 'Falli', saves: 'Parate',
};
export const REACTIONS: Array<{ code: ReactionCode; label: string; icon: string }> = [
  { code: 'applause', label: 'Bravi', icon: '👏' }, { code: 'fire', label: 'Che azione', icon: '🔥' },
  { code: 'wow', label: 'Incredibile', icon: '😮' }, { code: 'sad', label: 'Peccato', icon: '😕' },
];

// Minuto indicativo: parte da quando lo staff avvia il tempo. Non è un cronometro ufficiale.
export function approxMinute(c: Pick<MatchCenter, 'status' | 'half' | 'phase_started_at' | 'server_now'>, nowMs = Date.now(), serverNowMs?: number): number | null {
  if (c.status === 'half_time') return 45;
  if (c.status !== 'live' || !c.phase_started_at) return null;
  const skew = (serverNowMs ?? Date.parse(c.server_now)) - nowMs;
  const elapsed = Math.max(0, Math.floor((nowMs + skew - Date.parse(c.phase_started_at)) / 60000));
  return (c.half === 2 ? 45 : 0) + elapsed + 1;
}

export const fetchMatchCenter = (c: SupabaseClient, match: string) => rpc<MatchCenter>(c, 'match_center', { p_match: match });
export const reactToEvent = (c: SupabaseClient, event: string, code: ReactionCode | null) =>
  rpc<void>(c, 'react_event', { p_event: event, p_code: code });
export const deleteMatchEvent = (c: SupabaseClient, event: string) => rpc<void>(c, 'delete_match_event', { p_event: event });
export const setMatchSquad = (c: SupabaseClient, match: string, starters: string[], bench: string[]) =>
  rpc<void>(c, 'set_match_squad', { p_match: match, p_starters: starters, p_bench: bench });
export const setMatchStat = (c: SupabaseClient, match: string, key: string, cavour: number | null, opponent: number | null) =>
  rpc<void>(c, 'set_match_stat', { p_match: match, p_key: key, p_cavour: cavour, p_opponent: opponent });
