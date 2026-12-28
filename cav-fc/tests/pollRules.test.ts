import { describe, expect, it } from 'vitest';
import { cleanOptions, percent, pollDraftError } from '../src/features/polls/pollRules';

const now = Date.parse('2026-12-05T12:00:00Z');
const later = '2026-12-06T12:00:00Z';

describe('pollRules', () => {
  it('scarta le opzioni vuote', () => {
    expect(cleanOptions([' Sì ', '', '  ', 'No'])).toEqual(['Sì', 'No']);
  });
  it('accetta una bozza valida', () => {
    expect(pollDraftError('Quale maglia?', ['Rossa', 'Nera'], later, now)).toBeNull();
  });
  it('rifiuta poche opzioni, doppioni e chiusura passata', () => {
    expect(pollDraftError('Quale maglia?', ['Rossa', ''], later, now)).not.toBeNull();
    expect(pollDraftError('Quale maglia?', ['Rossa', 'rossa'], later, now)).not.toBeNull();
    expect(pollDraftError('Quale maglia?', ['Rossa', 'Nera'], '2026-12-01T00:00:00Z', now)).not.toBeNull();
  });
  it('calcola le percentuali senza dividere per zero', () => {
    expect(percent(1, 3)).toBe(33);
    expect(percent(0, 0)).toBe(0);
  });
});
