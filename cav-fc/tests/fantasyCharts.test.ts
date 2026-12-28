import { describe, expect, it } from 'vitest';
import { barWidths, sparkPath } from '../src/features/fantasy/charts';

describe('grafici Fanta-Cav', () => {
  it('nessun dato, nessun tracciato', () => expect(sparkPath([])).toBe(''));
  it('un solo punto non divide per zero', () => expect(sparkPath([5])).toMatch(/^M8\.0 /));
  it('il valore massimo sta in alto', () => {
    const p = sparkPath([0, 10], 100, 50, 5);
    expect(p).toBe('M5.0 45.0 L95.0 5.0');
  });
  it('le barre sono proporzionali e mai invisibili', () => {
    expect(barWidths([10, 5, 0])).toEqual([100, 50, 4]);
    expect(barWidths([0, 0])).toEqual([4, 4]);
  });
});
