import { describe, expect, it } from 'vitest';
import { passwordIssues, passwordStrength } from '../src/features/auth/passwordPolicy';

describe('policy password', () => {
  it('accetta una password robusta senza legami con l’email', () => {
    expect(passwordIssues('Tigre-Nebbia-42', 'mario.rossi@lcavour.it')).toEqual([]);
  });

  it('segnala lunghezza insufficiente', () => {
    expect(passwordIssues('Aa1!', 'x@lcavour.it').length).toBeGreaterThan(0);
  });

  it('richiede almeno tre tipi di caratteri', () => {
    expect(passwordIssues('abcdefghijklmnop', 'x@lcavour.it')).toHaveLength(1);
  });

  it('impedisce di includere la parte iniziale dell’email', () => {
    const issues = passwordIssues('Mario-Rossi-2026!', 'mario.rossi@lcavour.it');
    expect(issues.some((m) => m.includes('email'))).toBe(true);
  });

  it('l’indicatore cresce con la lunghezza e la varietà', () => {
    expect(passwordStrength('')).toBe(0);
    expect(passwordStrength('Tigre-Nebbia-42')).toBeGreaterThanOrEqual(3);
  });
});

import { generatePassword, loginDelaySeconds, passwordChecks, strengthLabel } from '../src/features/auth/passwordPolicy';
import { idleState } from '../src/features/auth/idle';

describe('policy estesa', () => {
  it('rifiuta parole comuni e ripetizioni', () => {
    expect(passwordIssues('Password-Cavour-2026', 'x@lcavour.it').length).toBeGreaterThan(0);
    expect(passwordIssues('Tigre-Nebbia-4222222', 'x@lcavour.it').length).toBeGreaterThan(0);
  });
  it('la lista a spunta segue i requisiti', () => {
    expect(passwordChecks('Tigre-Nebbia-42', 'mario.rossi@lcavour.it').every((c) => c.ok)).toBe(true);
    expect(passwordChecks('abc', 'x@lcavour.it').some((c) => !c.ok)).toBe(true);
  });
  it('la password generata rispetta sempre la policy', () => {
    for (let i = 0; i < 200; i++) {
      const p = generatePassword();
      expect(passwordIssues(p, 'mario.rossi@lcavour.it'), p).toEqual([]);
    }
  });
  it('etichette e pause dopo accessi falliti', () => {
    expect(strengthLabel(4)).toBe('Ottima');
    expect([0, 2, 3, 4, 5, 6, 9].map(loginDelaySeconds)).toEqual([0, 0, 5, 15, 30, 60, 60]);
  });
  it('inattività: preavviso e scadenza', () => {
    expect(idleState(10, 0, 100, 20)).toBe('active');
    expect(idleState(85, 0, 100, 20)).toBe('warning');
    expect(idleState(100, 0, 100, 20)).toBe('expired');
  });
});
