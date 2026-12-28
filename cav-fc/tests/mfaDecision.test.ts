import { describe, expect, it } from 'vitest';
import { decideMfaStep } from '../src/features/admin/mfaDecision';

describe('passo MFA', () => {
  it('sessione già aal2: nessuna richiesta', () => {
    expect(decideMfaStep({ currentLevel: 'aal2', hasVerifiedFactor: true })).toBe('ok');
  });

  it('fattore verificato ma sessione aal1: challenge', () => {
    expect(decideMfaStep({ currentLevel: 'aal1', hasVerifiedFactor: true })).toBe('challenge');
  });

  it('nessun fattore verificato: enrollment', () => {
    expect(decideMfaStep({ currentLevel: 'aal1', hasVerifiedFactor: false })).toBe('enroll');
    expect(decideMfaStep({ currentLevel: null, hasVerifiedFactor: false })).toBe('enroll');
  });
});
