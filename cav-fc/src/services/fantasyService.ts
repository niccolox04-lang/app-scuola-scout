import type { SupabaseClient } from '@supabase/supabase-js';
import { rpc } from './rpc';

export type Role = 'GK' | 'DEF' | 'MID' | 'FWD';

export interface Season {
  id: string; name: string; format: number; bench_size: number; budget: number;
  captain_multiplier: number; transfers_per_window: number; modules: string[];
}
export interface PoolPlayer {
  player_id: string; name: string; number: number | null; role: Role;
  price: number; available: boolean; note: string | null; points: number;
}
export interface FantasyTeam {
  name: string; hidden: boolean; module: string; starters: string[]; bench: string[];
  captain: string; vice: string; prices: Record<string, number>; gone: string[];
}
export interface FantasyState {
  season: Season | null;
  rules?: Record<string, number>;
  pool?: PoolPlayer[];
  team?: FantasyTeam | null;
  window?: { id: string; opens_at: string; closes_at: string; open: boolean; used: number } | null;
  deadline?: string | null;
  player: { opted_in: boolean } | null;
  can_manage: boolean;
}
export interface ScoreLine { code: string; count: number; points: number }
export interface Standings {
  teams: Array<{ team_id: string; name: string; nickname: string; hidden: boolean; mine: boolean; points: number; rounds: number; rank: number }>;
  players: Array<{ player_id: string; name: string; points: number; appearances: number }>;
  history: Array<{
    match_id: string; label: string; points: number; review: boolean;
    players: Array<{ name: string; points: number; leader: boolean; breakdown: ScoreLine[] | null }>;
    substitutions: Array<{ out: string; in: string }>;
  }>;
}
export interface StaffOverview {
  candidates: Array<{ player_id: string; name: string; role: Role; number: number | null; price: number | null; available: boolean | null; note: string | null }>;
  matches: Array<{ match_id: string; label: string; kickoff_at: string; validated_at: string | null; needs_review: boolean; mvp_open: boolean }>;
  windows: Array<{ id: string; opens_at: string; closes_at: string }>;
}
export interface TeamDraft {
  name: string; module: string; starters: string[]; bench: string[]; captain: string; vice: string;
}

// Versione del testo di consenso mostrato al calciatore.
export const FANTASY_DOCUMENT_VERSION = '2026-12-06-v1';

export const fetchFantasy = (c: SupabaseClient) => rpc<FantasyState>(c, 'fantasy_state');
export const fetchStandings = (c: SupabaseClient) => rpc<Standings>(c, 'fantasy_standings');
export const fetchFantasyStaff = (c: SupabaseClient) => rpc<StaffOverview>(c, 'fantasy_staff_overview');
export const saveTeam = (c: SupabaseClient, t: TeamDraft) => rpc<void>(c, 'fantasy_save_team', {
  p_name: t.name.trim(), p_module: t.module, p_starters: t.starters, p_bench: t.bench, p_captain: t.captain, p_vice: t.vice,
});
export const setFantasyOptIn = (c: SupabaseClient, on: boolean) =>
  rpc<void>(c, 'fantasy_set_opt_in', { p_on: on, p_document: FANTASY_DOCUMENT_VERSION });
export const createSeason = (c: SupabaseClient, s: { name: string; format: number; bench: number; budget: number; multiplier: number; transfers: number }) =>
  rpc<string>(c, 'fantasy_create_season', { p_name: s.name, p_format: s.format, p_bench: s.bench, p_budget: s.budget, p_multiplier: s.multiplier, p_transfers: s.transfers });
export const setListing = (c: SupabaseClient, player: string, price: number, available: boolean, note: string) =>
  rpc<void>(c, 'fantasy_set_listing', { p_player: player, p_price: price, p_available: available, p_note: note });
export const setScoringRule = (c: SupabaseClient, code: string, points: number) =>
  rpc<void>(c, 'fantasy_set_rule', { p_code: code, p_points: points });
export const openWindow = (c: SupabaseClient, opens: string, closes: string) =>
  rpc<string>(c, 'fantasy_open_window', { p_opens: opens, p_closes: closes });
export const closeWindow = (c: SupabaseClient, id: string) => rpc<void>(c, 'fantasy_close_window', { p_window: id });
export const validateMatch = (c: SupabaseClient, match: string) => rpc<void>(c, 'fantasy_validate_match', { p_match: match });
export const addAdjustment = (c: SupabaseClient, match: string, player: string, points: number, reason: string) =>
  rpc<void>(c, 'fantasy_add_adjustment', { p_match: match, p_player: player, p_points: points, p_reason: reason });
export const moderateTeam = (c: SupabaseClient, team: string, hidden: boolean) =>
  rpc<void>(c, 'fantasy_moderate_team', { p_team: team, p_hidden: hidden });

export interface Insights {
  round: null | {
    match_id: string; label: string;
    top_players: Array<{ name: string; role: Role; points: number }>;
    top_teams: Array<{ name: string; nickname: string; points: number; mine: boolean }>;
  };
  classes: Array<{ label: string; teams: number; avg_points: number; total_points: number }>;
  trend: Array<{ label: string; points: number; total: number; rank: number }>;
  records: Array<{ name: string; label: string; points: number }>;
}
export const fetchInsights = (c: SupabaseClient) => rpc<Insights>(c, 'fantasy_insights');

export interface League {
  id: string; name: string; owner: boolean; code: string | null;
  members: Array<{ nickname: string; team: string | null; mine: boolean; points: number; rank: number }>;
}
export const fetchLeagues = async (c: SupabaseClient) => (await rpc<League[] | null>(c, 'fantasy_my_leagues')) ?? [];
export const createLeague = (c: SupabaseClient, name: string) => rpc<string>(c, 'fantasy_create_league', { p_name: name });
/** Il nome della lega, oppure null se il codice non esiste. */
export const joinLeague = (c: SupabaseClient, code: string) => rpc<string | null>(c, 'fantasy_join_league', { p_code: code });
export const leaveLeague = (c: SupabaseClient, id: string) => rpc<void>(c, 'fantasy_leave_league', { p_league: id });
export const removeLeagueMember = (c: SupabaseClient, id: string, nickname: string) => rpc<void>(c, 'fantasy_remove_member', { p_league: id, p_nickname: nickname });
