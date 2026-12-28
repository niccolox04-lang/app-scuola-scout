import { describe, expect, it } from 'vitest';
import { validateProfileForm, publishBlockers } from '../src/features/player/playerProfileForm';

const ok = { sportsName: '', secondaryRole: '', heightCm: '', preferredFoot: '', traits: '', bio: '' };

describe('profilo giocatore: validazione', () => {
  it('accetta un profilo vuoto (tutti i campi sono facoltativi)', () => {
    const r = validateProfileForm(ok);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.sportsName).toBeNull();
      expect(r.value.heightCm).toBeNull();
    }
  });

  it('rifiuta un nome sportivo di una lettera o troppo lungo', () => {
    expect(validateProfileForm({ ...ok, sportsName: 'A' }).ok).toBe(false);
    expect(validateProfileForm({ ...ok, sportsName: 'x'.repeat(31) }).ok).toBe(false);
  });

  it('rifiuta altezze fuori intervallo', () => {
    expect(validateProfileForm({ ...ok, heightCm: '119' }).ok).toBe(false);
    expect(validateProfileForm({ ...ok, heightCm: '231' }).ok).toBe(false);
    expect(validateProfileForm({ ...ok, heightCm: '175' }).ok).toBe(true);
  });

  it('rifiuta piede e ruolo secondario sconosciuti', () => {
    expect(validateProfileForm({ ...ok, preferredFoot: 'destra' }).ok).toBe(false);
    expect(validateProfileForm({ ...ok, secondaryRole: 'ATT' }).ok).toBe(false);
  });

  it('rifiuta testi oltre il limite', () => {
    expect(validateProfileForm({ ...ok, traits: 'x'.repeat(201) }).ok).toBe(false);
    expect(validateProfileForm({ ...ok, bio: 'x'.repeat(401) }).ok).toBe(false);
  });
});

describe('profilo giocatore: pubblicazione', () => {
  it('non è pubblicabile senza collegamento, nome o conferma', () => {
    expect(publishBlockers({ sportsName: 'Luca', linked: false, confirmed: true }).length).toBe(1);
    expect(publishBlockers({ sportsName: null, linked: true, confirmed: true }).length).toBe(1);
    expect(publishBlockers({ sportsName: 'Luca', linked: true, confirmed: false }).length).toBe(1);
  });

  it('è pubblicabile solo con tutte le condizioni', () => {
    expect(publishBlockers({ sportsName: 'Luca', linked: true, confirmed: true })).toEqual([]);
  });
});
