import type { SupabaseClient } from '@supabase/supabase-js';

export interface TeamRecord {
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
}

export interface PlayerStat {
  playerId: string;
  name: string;
  number: number | null;
  appearances: number;
  goals: number;
  yellow: number;
  red: number;
}

export interface SeasonStats {
  team: TeamRecord;
  players: PlayerStat[];
}

type Raw = Record<string, unknown>;

export function toSeasonStats(data: unknown): SeasonStats {
  const root = (data ?? {}) as Raw;
  const t = (root.team ?? {}) as Raw;
  const n = (v: unknown) => Number(v ?? 0);
  return {
    team: {
      played: n(t.played), won: n(t.won), drawn: n(t.drawn), lost: n(t.lost),
      goalsFor: n(t.goals_for), goalsAgainst: n(t.goals_against),
    },
    players: ((root.players ?? []) as Raw[]).map((p) => ({
      playerId: String(p.player_id),
      name: String(p.name),
      number: p.shirt_number === null || p.shirt_number === undefined ? null : Number(p.shirt_number),
      appearances: n(p.appearances), goals: n(p.goals), yellow: n(p.yellow), red: n(p.red),
    })),
  };
}

// public.season_stats(): bilancio dalle partite terminate, giocatori solo se pubblicati.
export async function fetchSeasonStats(client: SupabaseClient): Promise<SeasonStats> {
  const { data, error } = await client.rpc('season_stats');
  if (error) throw new Error(error.message);
  return toSeasonStats(data);
}
