import { describe, expect, it } from 'vitest';
import { countdownLabel } from '../src/features/football/countdown';

const now = Date.parse('2026-12-05T12:00:00Z');

describe('countdownLabel', () => {
  it('usa l’unità più leggibile', () => {
    expect(countdownLabel('2026-12-05T12:30:00Z', now)).toBe('Tra 30 min');
    expect(countdownLabel('2026-12-05T17:00:00Z', now)).toBe('Tra 5 ore');
    expect(countdownLabel('2026-12-07T13:00:00Z', now)).toBe('Tra 2 giorni');
  });
  it('tace quando la partita è iniziata o la data non è valida', () => {
    expect(countdownLabel('2026-12-05T11:00:00Z', now)).toBeNull();
    expect(countdownLabel('boh', now)).toBeNull();
  });
});
