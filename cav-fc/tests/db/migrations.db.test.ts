// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest';
import { LocalDb } from './localDb';

let db: LocalDb;
beforeAll(async () => { db = await LocalDb.create(); }, 120_000);

describe('migrazioni in sequenza', () => {
  it('si applicano tutte su un database vuoto', async () => {
    const rows = await db.admin<{ n: number }>(`select count(*)::int as n from pg_tables where schemaname in ('core','football','community','game','security')`);
    expect(rows[0].n).toBeGreaterThan(15);
  });
});
