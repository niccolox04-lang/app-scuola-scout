// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest';
import { LocalDb } from './localDb';

let db: LocalDb;
let admin: string;
let coach: string;
let victim: string;
let playerId: string;

const status = async (id: string) =>
  (await db.admin<{ s: string }>(`select account_status as s from core.profiles where id = $1`, [id]))[0].s;
const requestId = async (user: string) =>
  (await db.admin<{ id: string }>(`select id from core.deletion_requests where user_id = $1 and status = 'pending'`, [user]))[0].id;
const execute = (by: string, id: string, aal: 'aal1' | 'aal2' = 'aal2') =>
  db.as(by, `select public.admin_execute_account_deletion($1, 'ELIMINA')`, [id], aal);

beforeAll(async () => {
  db = await LocalDb.create();
  admin = await db.user('Capo1', ['admin']);
  coach = await db.user('Mister1', ['coach']);
  victim = await db.user('Addio1', ['coach']);
  const [row] = await db.admin<{ id: string }>(
    `insert into football.players (display_name, shirt_number, user_id, publication_allowed)
     values ('Nome Cognome', 9, $1, true) returning id`, [victim]);
  playerId = row.id;
  await db.admin(`insert into football.player_profiles (player_id, sports_name, is_published, published_at)
                  values ($1, 'Bomber', true, now())`, [playerId]);
  await db.admin(`insert into game.point_transactions (user_id, amount, reason, source_type, source_id, idempotency_key)
                  values ($1, 40, 'Presenza', 'test', 'x', 'k-1')`, [victim]);
}, 120_000);

describe('richiesta di eliminazione', () => {
  it('serve la parola di conferma e un amministratore non può chiederla da solo', async () => {
    await expect(db.as(victim, `select public.request_account_deletion('si')`)).rejects.toThrow(/ELIMINA/);
    await expect(db.as(admin, `select public.request_account_deletion('ELIMINA')`)).rejects.toThrow(/amministratore/);
  });

  it('nasconde subito il profilo e si può annullare senza ripubblicare', async () => {
    await db.as(victim, `select public.request_account_deletion('ELIMINA')`);
    expect(await status(victim)).toBe('deleted_pending');
    expect(await db.as(coach, `select * from public.roster()`)).toHaveLength(0);
    expect(await db.as(coach, `select * from public.leaderboard(10)`)).toHaveLength(0);
    await db.as(victim, `select public.cancel_account_deletion()`);
    expect(await status(victim)).toBe('active');
    expect(await db.as(coach, `select * from public.roster()`)).toHaveLength(0);
  });

  it('l’utente non può cambiarsi lo stato da solo', async () => {
    await expect(db.as(victim, `update core.profiles set account_status = 'suspended' where id = $1`, [victim])).rejects.toThrow(/protetto/);
  });

  it('annullare non toglie una sospensione', async () => {
    const other = await db.user('Sospeso1');
    await db.as(other, `select public.request_account_deletion('ELIMINA')`);
    await db.as(admin, `select public.admin_set_status($1, 'suspended', 'prova')`, [other], 'aal2');
    await db.as(other, `select public.cancel_account_deletion()`);
    expect(await status(other)).toBe('suspended');
  });
});

describe('esecuzione', () => {
  beforeAll(async () => {
    await db.as(victim, `select public.request_account_deletion('ELIMINA')`);
  });

  it('solo un amministratore con secondo fattore', async () => {
    const id = await requestId(victim);
    await expect(execute(coach, id)).rejects.toThrow(/amministratori/);
    await expect(execute(admin, id, 'aal1')).rejects.toThrow(/due fattori/);
    await expect(execute(victim, id)).rejects.toThrow(/amministratori/);
  });

  it('si ferma se restano fotografie', async () => {
    await db.admin(`insert into storage.objects (bucket_id, name, owner_id) values ('player-photos', $1, $2)`,
      [`${playerId}/00000000-0000-0000-0000-000000000001.jpg`, victim]);
    const id = await requestId(victim);
    await expect(execute(admin, id)).rejects.toThrow(/fotografie/);
    const [row] = await db.as<{ photo_paths: string[] }>(admin, `select photo_paths from public.admin_list_deletion_requests()`, [], 'aal2');
    expect(row.photo_paths).toHaveLength(1);
    await db.admin(`delete from storage.objects`);
  });

  it('anonimizza, conserva i registri e libera l’email', async () => {
    await execute(admin, await requestId(victim));
    const [p] = await db.admin<Record<string, unknown>>(`select * from core.profiles where id = $1`, [victim]);
    expect(p).toMatchObject({ nickname: null, class_year: null, account_status: 'deleted' });
    const [u] = await db.admin<{ email: string; encrypted_password: string }>(`select email, encrypted_password from auth.users where id = $1`, [victim]);
    expect(u.email).toBe(`deleted+${victim}@deleted.invalid`);
    const [pl] = await db.admin<Record<string, unknown>>(`select * from football.players where id = $1`, [playerId]);
    expect(pl).toMatchObject({ user_id: null, display_name: 'Giocatore rimosso', is_active: false });
    expect(await db.admin(`select 1 from core.user_roles where user_id = $1`, [victim])).toHaveLength(0);
    expect(await db.admin(`select 1 from game.point_transactions where user_id = $1`, [victim])).toHaveLength(1);
    expect((await db.admin(`select 1 from security.audit_log where entity_id = $1 and action = 'account.deleted'`, [victim])).length).toBe(1);
    await db.admin(`insert into auth.users (email) values ('addio1@lcavour.it')`);
  });

  it('non è riattivabile e il vincolo di dominio resta in vigore', async () => {
    await expect(db.as(admin, `select public.admin_set_status($1, 'active', 'prova')`, [victim], 'aal2')).rejects.toThrow(/riattivato/);
    await expect(db.admin(`update auth.users set email = 'x@gmail.com' where id = $1`, [coach])).rejects.toThrow(/lcavour/);
    await expect(db.admin(`update auth.users set email = $2 where id = $1`, [coach, `deleted+${coach}@deleted.invalid`])).rejects.toThrow(/lcavour/);
  });
});
