// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest';
import { LocalDb } from './localDb';

let db: LocalDb;
let coach: string;
let captain: string;
let fan: string;

beforeAll(async () => {
  db = await LocalDb.create();
  coach = await db.user('Coach2', ['coach']);
  captain = await db.user('Cap2', ['captain']);
  fan = await db.user('Fan2');
}, 120_000);

const create = (by: string | null, opponent: string) => db.as<{ id: string }>(by,
  `select public.create_match($1, true, 'Torneo', now() + interval '5 days', 'Campo', false) as id`, [opponent]);

describe('calendario', () => {
  it('solo lo staff crea partite', async () => {
    await expect(create(fan, 'Liceo X')).rejects.toThrow(/staff/);
    await expect(create(captain, 'Liceo X')).rejects.toThrow(/staff/);
    await expect(create(null, 'Liceo X')).rejects.toThrow(/permission denied/);
  });

  it('crea le squadre una sola volta e la partita è visibile', async () => {
    await create(coach, 'Liceo Mamiani');
    const [{ id }] = await create(coach, 'liceo mamiani');
    const [{ n }] = await db.admin<{ n: number }>(`select count(*)::int as n from football.teams`);
    expect(n).toBe(2);
    expect(await db.as(fan, `select * from public.upcoming_matches(5)`)).toHaveLength(2);
    await db.as(coach, `select public.reschedule_match($1, now() + interval '9 days', null, null)`, [id]);
    await expect(db.as(fan, `select public.reschedule_match($1, now() + interval '9 days', null, null)`, [id])).rejects.toThrow(/staff/);
    await db.as(coach, `select public.set_match_result($1, 'cancelled', null, null)`, [id]);
    await expect(db.as(coach, `select public.reschedule_match($1, now() + interval '9 days', null, null)`, [id])).rejects.toThrow(/iniziata/);
  });
});

describe('superficie pubblica', () => {
  it('lo storico consensi è personale e chiuso agli anonimi', async () => {
    await db.as(fan, `select public.set_notification_preferences(true, true, true, false, false, '2026-12-06-v1')`);
    expect(await db.as(fan, `select * from public.my_consents()`)).toHaveLength(1);
    expect(await db.as(coach, `select * from public.my_consents()`)).toHaveLength(0);
    await expect(db.as(null, `select * from public.my_consents()`)).rejects.toThrow(/permission denied/);
  });

  it('gli anonimi eseguono solo le funzioni di consultazione pubblica', async () => {
    const rows = await db.admin<{ name: string }>(
      `select p.proname as name from pg_proc p where p.pronamespace = 'public'::regnamespace
         and has_function_privilege('anon', p.oid, 'execute')
         and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
       order by 1`);
    const anonymous = rows.map((r) => r.name);
    for (const forbidden of ['create_match', 'my_notifications', 'request_account_deletion', 'admin_execute_account_deletion',
      'service_claim_emails', 'list_polls', 'season_stats', 'set_callups', 'admin_set_role']) {
      expect(anonymous).not.toContain(forbidden);
    }
  });
});
