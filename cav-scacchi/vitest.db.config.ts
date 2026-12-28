import { defineConfig } from 'vitest/config';

// Postgres in memoria (WASM) con tutte le migrazioni e utenti finti.
export default defineConfig({
  test: { include: ['tests/db/**/*.test.ts'], environment: 'node', pool: 'forks', fileParallelism: false, execArgv: ['--liftoff-only'], testTimeout: 60_000, hookTimeout: 120_000 },
});
