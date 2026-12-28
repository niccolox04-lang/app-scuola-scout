import type { SupabaseClient } from '@supabase/supabase-js';
import { isMatchStatus, type MatchStatus } from '../features/football/matchStatus';

export interface UpcomingMatch {
  id: string;
  competition: string;
  kickoffAt: string;
  predictionsCloseAt: string;
  venue: string | null;
  status: MatchStatus;
  homeName: string;
  awayName: string;
  homeScore: number | null;
  awayScore: number | null;
  isDerby: boolean;
  isCavourHome: boolean;
}

// Converte una riga dei wrapper pubblici. Uno stato sconosciuto è un errore di dati.
export function toMatch(r: Record<string, unknown>): UpcomingMatch {
  if (!isMatchStatus(r.status)) {
    throw new Error(`Stato partita non riconosciuto: ${String(r.status)}`);
  }
  return {
    id: String(r.id),
    competition: String(r.competition),
    kickoffAt: String(r.kickoff_at),
    predictionsCloseAt: String(r.predictions_close_at),
    venue: (r.venue as string | null) ?? null,
    status: r.status,
    homeName: String(r.home_name),
    awayName: String(r.away_name),
    homeScore: (r.home_score as number | null) ?? null,
    awayScore: (r.away_score as number | null) ?? null,
    isDerby: Boolean(r.is_derby),
    isCavourHome: Boolean(r.is_cavour_home),
  };
}

export async function fetchUpcomingMatches(client: SupabaseClient, limit = 5): Promise<UpcomingMatch[]> {
  const { data, error } = await client.rpc('upcoming_matches', { p_limit: limit });
  if (error) throw new Error(error.message);
  return ((data ?? []) as Array<Record<string, unknown>>).map(toMatch);
}
