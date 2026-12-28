import { describe, expect, it } from 'vitest';
import { roundReport, type Round } from '../src/features/fantasy/report';

const r = (points: number, players: Array<[string, number, boolean]>, subs = 0): Round => ({
  match_id: 'm', label: 'x', points, review: false,
  players: players.map(([name, p, leader]) => ({ name, points: p, leader, breakdown: null })),
  substitutions: Array.from({ length: subs }, () => ({ out: 'a', in: 'b' })),
});

describe('pagella della giornata', () => {
  it('trova migliore, peggiore, extra del capitano e differenza', () => {
    const rounds = [r(42, [['A', 9, true], ['B', 2, false], ['C', 6, false]], 1), r(30, [['A', 5, false]])];
    expect(roundReport(rounds, 0, 2)).toEqual({
      best: { name: 'A', points: 9 }, worst: { name: 'B', points: 2 },
      captain: { name: 'A', extra: 9 }, substitutions: 1, trendVsPrev: 12,
    });
  });
  it('senza giocatori o senza capitano non inventa nulla', () => {
    expect(roundReport([r(0, [])], 0, 2)).toBeNull();
    const only = roundReport([r(5, [['A', 5, false]])], 0, 2)!;
    expect(only.captain).toBeNull();
    expect(only.worst).toBeNull();
    expect(only.trendVsPrev).toBeNull();
  });
});
