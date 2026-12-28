import { describe, expect, it } from 'vitest';
import { isInstitutionalEmail, normalizeEmail } from '../src/features/auth/domain';

describe('dominio istituzionale', () => {
  it('accetta indirizzi @lcavour.it', () => {
    expect(isInstitutionalEmail('mario.rossi@lcavour.it')).toBe(true);
  });

  it('normalizza maiuscole e spazi ai bordi', () => {
    expect(isInstitutionalEmail('  MARIO.ROSSI@LCAVOUR.IT ')).toBe(true);
    expect(normalizeEmail(' A@B.IT ')).toBe('a@b.it');
  });

  it('rifiuta domini esterni, sottodomini e domini simili', () => {
    for (const e of [
      'a@gmail.com',
      'a@x.lcavour.it',
      'a@lcavour.it.evil.com',
      'a@liceocavour.it',
      'a@lcavour.it.',
      'a@lcavour.co',
    ]) {
      expect(isInstitutionalEmail(e)).toBe(false);
    }
  });

  it('rifiuta formati ambigui: più @, spazi, parte locale vuota', () => {
    expect(isInstitutionalEmail('a@b@lcavour.it')).toBe(false);
    expect(isInstitutionalEmail('a b@lcavour.it')).toBe(false);
    expect(isInstitutionalEmail('@lcavour.it')).toBe(false);
    expect(isInstitutionalEmail('lcavour.it')).toBe(false);
    expect(isInstitutionalEmail('')).toBe(false);
  });
});
