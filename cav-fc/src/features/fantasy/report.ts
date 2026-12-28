import type { Standings } from '../../services/fantasyService';

export type Round = Standings['history'][number];

export interface RoundReport {
  best: { name: string; points: number } | null;
  worst: { name: string; points: number } | null;
  captain: { name: string; extra: number } | null;
  substitutions: number;
  trendVsPrev: number | null;
}

// Pagella della giornata, calcolata solo dai punteggi già pubblicati. Il capitano vale (moltiplicatore − 1) volte i suoi punti in più.
export function roundReport(rounds: Round[], index: number, multiplier: number): RoundReport | null {
  const r = rounds[index];
  if (!r || r.players.length === 0) return null;
  const sorted = [...r.players].sort((a, b) => b.points - a.points);
  const lead = r.players.find((p) => p.leader);
  const prev = rounds[index + 1]; // la cronologia è dalla più recente
  return {
    best: { name: sorted[0].name, points: sorted[0].points },
    worst: sorted.length > 1 ? { name: sorted[sorted.length - 1].name, points: sorted[sorted.length - 1].points } : null,
    captain: lead ? { name: lead.name, extra: Math.round(lead.points * (multiplier - 1) * 10) / 10 } : null,
    substitutions: r.substitutions.length,
    trendVsPrev: prev ? Number(r.points) - Number(prev.points) : null,
  };
}
