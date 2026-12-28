import { describe, expect, it } from 'vitest';
import { frameBytes, nextQuality, topicFor } from '../src/features/fancam/transport';

describe('trasporto Fan-Cam', () => {
  it('il canale è legato alla partita', () => expect(topicFor('abc')).toBe('fancam:abc'));
  it('abbassa la qualità se il fotogramma è pesante e la alza se è leggero', () => {
    expect(nextQuality(0.5, 100_000)).toBeLessThan(0.5);
    expect(nextQuality(0.5, 10_000)).toBeGreaterThan(0.5);
    expect(nextQuality(0.5, 45_000)).toBe(0.5);
  });
  it('resta entro i limiti', () => {
    expect(nextQuality(0.25, 500_000)).toBe(0.25);
    expect(nextQuality(0.8, 1000)).toBe(0.8);
  });
  it('stima i byte di un data URL', () => expect(frameBytes('data:image/jpeg;base64,AAAAAAAA')).toBe(6));
});
