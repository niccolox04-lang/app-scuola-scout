import { describe, expect, it } from 'vitest';
import { toMatch } from '../src/services/footballService';
import { labelForEvent, EVENT_KINDS } from '../src/features/football/eventKinds';

const base = {
  id: 'm1', competition: 'Campionato', kickoff_at: '2026-12-05T14:00:00Z',
  predictions_close_at: '2026-12-05T13:00:00Z', venue: null, status: 'scheduled',
  home_name: 'Cavour', away_name: 'Gobetti', home_score: null, away_score: null,
  is_derby: false, is_cavour_home: true,
};

describe('mappatura partite', () => {
  it('converte una riga valida', () => {
    const m = toMatch(base);
    expect(m.homeName).toBe('Cavour');
    expect(m.homeScore).toBeNull();
    expect(m.isCavourHome).toBe(true);
  });

  it('rifiuta uno stato sconosciuto invece di mostrarlo come programmata', () => {
    expect(() => toMatch({ ...base, status: 'boh' })).toThrow();
  });
});

describe('tipi di evento', () => {
  it('ogni tipo ha un’etichetta italiana', () => {
    for (const k of EVENT_KINDS) expect(labelForEvent(k)).not.toBe(k);
  });

  it('un tipo sconosciuto viene mostrato così com’è', () => {
    expect(labelForEvent('altro')).toBe('altro');
  });
});
