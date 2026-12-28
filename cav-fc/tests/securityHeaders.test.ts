import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const toml = readFileSync('netlify.toml', 'utf8');
const csp = /Content-Security-Policy = "([^"]+)"/.exec(toml)?.[1] ?? '';

// Guardia: queste regole non devono essere indebolite per far passare un test o una prova.
describe('header di sicurezza (netlify.toml)', () => {
  it('CSP chiusa: niente script o stili inline, niente eval, niente frame', () => {
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("style-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toMatch(/unsafe-inline|unsafe-eval|\*(?!\.supabase)/);
  });
  it('connessioni solo verso Supabase e lo stesso dominio', () => {
    const connect = /connect-src ([^;]+)/.exec(csp)?.[1] ?? '';
    expect(connect.split(' ').sort()).toEqual(["'self'", 'https://*.supabase.co', 'wss://*.supabase.co'].sort());
  });
  it('intestazioni di protezione presenti', () => {
    for (const h of ['X-Content-Type-Options = "nosniff"', 'X-Frame-Options = "DENY"', 'Referrer-Policy', 'Cross-Origin-Opener-Policy = "same-origin"', 'Cross-Origin-Resource-Policy = "same-origin"']) {
      expect(toml).toContain(h);
    }
  });
  it('microfono sempre vietato, fotocamera solo per il sito stesso', () => {
    expect(toml).toContain('microphone=()');
    expect(toml).toContain('camera=(self)');
  });
  it('nessun segreto nel codice del browser', () => {
    const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
    const bad = walk('src').filter((f) => /\.(ts|tsx)$/.test(f)).filter((f) => /service_role|sb_secret_|SERVICE_ROLE/.test(readFileSync(f, 'utf8')));
    expect(bad).toEqual([]);
  });
});
