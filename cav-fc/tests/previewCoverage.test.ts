// @vitest-environment node
// L'anteprima con dati simulati deve rispondere a ogni funzione che l'interfaccia chiama.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const files = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? files(path) : [path];
});
const names = (text: string, pattern: RegExp) => [...text.matchAll(pattern)].map((m) => m[1]);

describe('anteprima UI', () => {
  it('simula tutte le funzioni usate dall’app', () => {
    const used = new Set(files('src').flatMap((f) => names(readFileSync(f, 'utf8'), /\.rpc\(\s*'([a-z0-9_]+)'/g)));
    const mocked = new Set(names(readFileSync('qa/ui-smoke/harness.tsx', 'utf8'), /case '([a-z0-9_]+)':/g));
    expect(used.size).toBeGreaterThan(40);
    expect([...used].filter((n) => !mocked.has(n))).toEqual([]);
  });
});
