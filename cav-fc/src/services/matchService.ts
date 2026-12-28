import type { SupabaseClient } from '@supabase/supabase-js';
import { toMatch, type UpcomingMatch } from './footballService';
import type { MatchStatus } from '../features/football/matchStatus';
import type { Player } from './teamService';

export interface TimelineEvent {
  minute: number | null;
  kind: string;
  playerName: string | null;
}

export interface MvpResult {
  playerId: string;
  playerName: string;
  votes: number;
}

function rows(data: unknown): Array<Record<string, unknown>> {
  return (data ?? []) as Array<Record<string, unknown>>;
}

export async function fetchFinishedMatches(client: SupabaseClient, limit = 20): Promise<UpcomingMatch[]> {
  const { data, error } = await client.rpc('finished_matches', { p_limit: limit });
  if (error) throw new Error(error.message);
  return rows(data).map(toMatch);
}

export async function fetchMatchDetail(client: SupabaseClient, matchId: string): Promise<UpcomingMatch | null> {
  const { data, error } = await client.rpc('match_detail', { p_match: matchId });
  if (error) throw new Error(error.message);
  const list = rows(data);
  return list.length > 0 ? toMatch(list[0]) : null;
}

export async function fetchTimeline(client: SupabaseClient, matchId: string): Promise<TimelineEvent[]> {
  const { data, error } = await client.rpc('match_timeline', { p_match: matchId });
  if (error) throw new Error(error.message);
  return rows(data).map((r) => ({
    minute: r.minute === null || r.minute === undefined ? null : Number(r.minute),
    kind: String(r.kind),
    playerName: (r.player_name as string | null) ?? null,
  }));
}

export async function fetchMvpResults(client: SupabaseClient, matchId: string): Promise<MvpResult[]> {
  const { data, error } = await client.rpc('mvp_results', { p_match: matchId });
  if (error) throw new Error(error.message);
  return rows(data).map((r) => ({
    playerId: String(r.player_id),
    playerName: String(r.player_name),
    votes: Number(r.votes),
  }));
}

export async function fetchMyMvp(client: SupabaseClient, matchId: string): Promise<string | null> {
  const { data, error } = await client.rpc('my_mvp_vote', { p_match: matchId });
  if (error) throw new Error(error.message);
  return data ? String(data) : null;
}

export async function castMvp(client: SupabaseClient, matchId: string, playerId: string): Promise<void> {
  const { error } = await client.rpc('cast_mvp_vote', { p_match: matchId, p_player: playerId });
  if (error) throw new Error(error.message);
}

export async function setMatchResult(
  client: SupabaseClient,
  input: { matchId: string; status: MatchStatus; home: number | null; away: number | null },
): Promise<void> {
  const { error } = await client.rpc('set_match_result', {
    p_match: input.matchId,
    p_status: input.status,
    p_home: input.home,
    p_away: input.away,
  });
  if (error) throw new Error(error.message);
}

export async function addMatchEvent(
  client: SupabaseClient,
  input: { matchId: string; minute: number; kind: string; playerId: string | null; relatedId?: string | null },
): Promise<void> {
  const { error } = await client.rpc('add_match_event', {
    p_match: input.matchId,
    p_minute: input.minute,
    p_kind: input.kind,
    p_player: input.playerId,
    p_related: input.relatedId ?? null,
  });
  if (error) throw new Error(error.message);
}

export async function fetchLineup(client: SupabaseClient, matchId: string): Promise<Player[]> {
  const { data, error } = await client.rpc('match_lineup', { p_match: matchId });
  if (error) throw new Error(error.message);
  return rows(data).map((r) => ({
    id: String(r.player_id),
    name: String(r.display_name),
    number: r.shirt_number === null || r.shirt_number === undefined ? null : Number(r.shirt_number),
    role: null,
    bio: null,
    photoPath: null,
    secondaryRole: null,
    heightCm: null,
    preferredFoot: null,
    traits: null,
  }));
}

export async function setLineup(client: SupabaseClient, matchId: string, playerIds: string[]): Promise<void> {
  const { error } = await client.rpc('set_lineup', { p_match: matchId, p_players: playerIds });
  if (error) throw new Error(error.message);
}

export interface NewMatch {
  opponent: string;
  atHome: boolean;
  competition: string;
  kickoff: string; // ISO
  venue: string;
  derby: boolean;
}

// public.create_match: solo staff; crea la squadra avversaria se non esiste.
export async function createMatch(client: SupabaseClient, m: NewMatch): Promise<void> {
  const { error } = await client.rpc('create_match', {
    p_opponent: m.opponent.trim(), p_cavour_home: m.atHome, p_competition: m.competition.trim(),
    p_kickoff: m.kickoff, p_venue: m.venue.trim() || null, p_derby: m.derby,
  });
  if (error) throw new Error(error.message);
}

export async function rescheduleMatch(client: SupabaseClient, matchId: string, kickoff: string): Promise<void> {
  const { error } = await client.rpc('reschedule_match', {
    p_match: matchId, p_kickoff: kickoff, p_competition: null, p_venue: null,
  });
  if (error) throw new Error(error.message);
}
