import { defineConfig } from 'vitest/config';

// Postgres in memoria (WASM). --liftoff-only evita che V8 esaurisca la memoria compilando.
export default defineConfig({
  test: {
    include: ['tests/db/**/*.db.test.ts'],
    environment: 'node',
    pool: 'forks',
    fileParallelism: false,
    execArgv: ['--liftoff-only'],
    testTimeout: 60_000,
    hookTimeout: 120_000,
  },
});
