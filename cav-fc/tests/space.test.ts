import { describe, expect, it } from 'vitest';
import { badges, toIcs } from '../src/features/space/space';

describe('calendario personale', () => {
  it('genera eventi validi e protegge i caratteri speciali', () => {
    const ics = toIcs([{ kind: 'match', at: '2026-12-08T14:00:00Z', title: 'Cavour – Rivale, finale; ore 15', detail: null, source_id: 'a' }], new Date('2026-12-06T10:00:00Z'));
    expect(ics).toContain('DTSTART:20261208T140000Z');
    expect(ics).toContain('DTEND:20261208T153000Z');
    expect(ics).toContain('finale\\; ore 15');
    expect(ics.startsWith('BEGIN:VCALENDAR')).toBe(true);
  });
  it('salta date non valide', () => {
    expect(toIcs([{ kind: 'match', at: 'boh', title: 'x', detail: null, source_id: null }])).not.toContain('VEVENT');
  });
});
describe('riconoscimenti', () => {
  const base = { attendance: 0, predictions: 0, predictions_settled: 0, predictions_correct: 0, mvp_votes: 0, points: 0, history: [], mvp_awards: [] };
  it('nessuno senza attività', () => expect(badges(base).some((b) => b.earned)).toBe(false));
  it('assegna in base ai dati', () => {
    const b = badges({ ...base, attendance: 5, predictions_settled: 5, predictions_correct: 4, points: 120 });
    expect(b.filter((x) => x.earned).map((x) => x.key)).toEqual(['first', 'regular', 'oracle', 'hundred']);
  });
});
