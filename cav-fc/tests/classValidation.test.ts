import { describe, expect, it } from 'vitest';
import {
  formatClass,
  isClassSection,
  isClassYear,
} from '../src/features/auth/classValidation';

describe('classValidation', () => {
  it('accetta anni 1–5', () => {
    for (const y of [1, 2, 3, 4, 5]) expect(isClassYear(y)).toBe(true);
  });

  it('rifiuta anni fuori intervallo e tipi errati', () => {
    for (const v of [0, 6, -1, 2.5, '3', null, undefined]) expect(isClassYear(v)).toBe(false);
  });

  it('accetta sezioni A–H', () => {
    for (const s of ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']) expect(isClassSection(s)).toBe(true);
  });

  it('rifiuta sezioni arbitrarie, minuscole e stringhe multiple', () => {
    for (const s of ['I', 'a', 'AB', '', 'Z', 1, null]) expect(isClassSection(s)).toBe(false);
  });

  it('formatta la classe completa', () => {
    expect(formatClass(3, 'C')).toBe('3C');
    expect(formatClass(5, 'H')).toBe('5H');
  });
});
