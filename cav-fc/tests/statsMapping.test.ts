import { describe, expect, it } from 'vitest';
import { toSeasonStats } from '../src/services/statsService';

describe('toSeasonStats', () => {
  it('converte bilancio e giocatori', () => {
    const s = toSeasonStats({
      team: { played: 3, won: 1, drawn: 1, lost: 1, goals_for: 5, goals_against: 7 },
      players: [{ player_id: 'a', name: 'Luca', shirt_number: null, appearances: 2, goals: 1, yellow: 0, red: 0 }],
    });
    expect(s.team.goalsFor).toBe(5);
    expect(s.players[0]).toMatchObject({ name: 'Luca', number: null, goals: 1 });
  });
  it('regge una risposta vuota', () => {
    expect(toSeasonStats(null)).toEqual({
      team: { played: 0, won: 0, drawn: 0, lost: 0, goalsFor: 0, goalsAgainst: 0 }, players: [],
    });
  });
});
