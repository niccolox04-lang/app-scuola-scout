import { describe, expect, it } from 'vitest';
import { fitWithin, photoObjectPath, validateInputFile } from '../src/features/player/photoRules';

describe('validateInputFile', () => {
  it('accetta JPEG, PNG e WebP entro 10 MB', () => {
    expect(validateInputFile({ type: 'image/jpeg', size: 500_000 })).toBeNull();
    expect(validateInputFile({ type: 'image/png', size: 500_000 })).toBeNull();
    expect(validateInputFile({ type: 'image/webp', size: 500_000 })).toBeNull();
  });
  it('rifiuta formati diversi, file vuoti e file troppo grandi', () => {
    expect(validateInputFile({ type: 'image/gif', size: 1000 })).not.toBeNull();
    expect(validateInputFile({ type: 'application/pdf', size: 1000 })).not.toBeNull();
    expect(validateInputFile({ type: 'image/jpeg', size: 0 })).not.toBeNull();
    expect(validateInputFile({ type: 'image/jpeg', size: 11 * 1024 * 1024 })).not.toBeNull();
  });
});

describe('fitWithin', () => {
  it('riduce mantenendo le proporzioni', () => {
    expect(fitWithin(4000, 2000, 800)).toEqual({ width: 800, height: 400 });
    expect(fitWithin(1500, 3000, 800)).toEqual({ width: 400, height: 800 });
  });
  it('non ingrandisce le immagini piccole', () => {
    expect(fitWithin(300, 200, 800)).toEqual({ width: 300, height: 200 });
  });
  it('gestisce dimensioni non valide', () => {
    expect(fitWithin(0, 100, 800)).toEqual({ width: 0, height: 0 });
  });
});

describe('photoObjectPath', () => {
  it('usa la cartella del giocatore e l’estensione jpg', () => {
    expect(photoObjectPath('abc', 'def')).toBe('abc/def.jpg');
  });
});
