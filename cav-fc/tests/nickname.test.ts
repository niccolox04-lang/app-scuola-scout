import { describe, expect, it } from 'vitest';
import { isValidNickname } from '../src/features/profile/nickname';

describe('nickname', () => {
  it('accetta nickname validi', () => {
    for (const n of ['abc', 'Mario_92', 'A1_b2_C3']) expect(isValidNickname(n)).toBe(true);
  });

  it('rifiuta lunghezze non ammesse', () => {
    expect(isValidNickname('ab')).toBe(false);
    expect(isValidNickname('a'.repeat(21))).toBe(false);
  });

  it('rifiuta spazi, simboli e caratteri accentati', () => {
    for (const n of ['mario rossi', 'mario.rossi', 'mario!', 'perché', 'ciao-ciao']) {
      expect(isValidNickname(n)).toBe(false);
    }
  });
});
