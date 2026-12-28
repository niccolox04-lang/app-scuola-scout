import { describe, expect, it } from 'vitest';
import { qrImageSrc } from '../src/features/admin/mfaQr';

const SVG = '<svg xmlns="http://www.w3.org/2000/svg"><rect fill="#000"/></svg>';

describe('qrImageSrc', () => {
  it('codifica un SVG grezzo', () => {
    expect(qrImageSrc(SVG)).toBe(`data:image/svg+xml;utf8,${encodeURIComponent(SVG)}`);
  });

  it('non raddoppia il prefisso aggiunto da supabase-js', () => {
    expect(qrImageSrc(`data:image/svg+xml;utf-8,${SVG}`)).toBe(`data:image/svg+xml;utf8,${encodeURIComponent(SVG)}`);
  });
});
