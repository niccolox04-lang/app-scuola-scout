import { describe, expect, it } from 'vitest';
import { validatePlayerForm } from '../src/features/staff/playerForm';

const base = { name: 'Luca Bianchi', number: '9', role: 'FWD', bio: '' };

describe('validazione giocatore', () => {
  it('accetta un modulo completo', () => {
    const r = validatePlayerForm(base);
    expect(r.ok).toBe(true);
  });

  it('accetta campi facoltativi vuoti', () => {
    const r = validatePlayerForm({ name: 'Ada', number: '', role: '', bio: '  ' });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.number).toBeNull();
      expect(r.value.role).toBeNull();
      expect(r.value.bio).toBeNull();
    }
  });

  it('rifiuta nomi troppo brevi o troppo lunghi', () => {
    expect(validatePlayerForm({ ...base, name: 'A' }).ok).toBe(false);
    expect(validatePlayerForm({ ...base, name: 'x'.repeat(41) }).ok).toBe(false);
  });

  it('rifiuta numeri di maglia fuori intervallo o non interi', () => {
    for (const n of ['0', '100', '3.5', 'abc']) {
      expect(validatePlayerForm({ ...base, number: n }).ok).toBe(false);
    }
  });

  it('rifiuta ruoli sconosciuti', () => {
    expect(validatePlayerForm({ ...base, role: 'PORTIERE' }).ok).toBe(false);
  });

  it('rifiuta presentazioni oltre 400 caratteri', () => {
    expect(validatePlayerForm({ ...base, bio: 'x'.repeat(401) }).ok).toBe(false);
  });
});
