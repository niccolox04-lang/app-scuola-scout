import { describe, expect, it } from 'vitest';
import { STATUS_LABEL, isMatchStatus, MATCH_STATUSES } from '../src/features/football/matchStatus';

describe('stati partita', () => {
  it('ogni stato ha un’etichetta italiana', () => {
    for (const s of MATCH_STATUSES) expect(STATUS_LABEL[s].length).toBeGreaterThan(0);
  });

  it('riconosce solo gli stati previsti', () => {
    expect(isMatchStatus('live')).toBe(true);
    expect(isMatchStatus('LIVE')).toBe(false);
    expect(isMatchStatus('unknown')).toBe(false);
    expect(isMatchStatus(null)).toBe(false);
  });
});
