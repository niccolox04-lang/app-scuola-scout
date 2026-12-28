// @vitest-environment node
// Percorsi completi: adesione del giocatore, capitano, coach e protezione delle funzioni admin.
import { beforeAll, describe, expect, it } from 'vitest';
import { LocalDb } from './localDb';

let db: LocalDb;
let admin: string;
let coach: string;
let student: string;
let fan: string;
let playerId: string;
const DOC = '2026-11-30-v1';

const roster = (as: string) => db.as<{ player_id: string; display_name: string; photo_path: string | null }>(as, `select * from public.roster()`);

beforeAll(async () => {
  db = await LocalDb.create();
  admin = await db.user('Preside1', ['admin']);
  coach = await db.user('Coach3', ['coach']);
  student = await db.user('Nuovo1');
  fan = await db.user('Fan3');
}, 120_000);

describe('adesione volontaria del giocatore', () => {
  it('richiesta, approvazione admin, autorizzazione e pubblicazione sono passi separati', async () => {
    await db.as(student, `select public.set_player_intent('player')`);
    const [row] = await db.as<{ id: string }>(coach, `select public.create_player('Nuovo Giocatore', 11::smallint, 'FWD', null) as id`);
    playerId = row.id;
    const [claim] = await db.as<{ claim_id: string }>(admin, `select claim_id from public.admin_list_player_claims('pending')`, [], 'aal2');
    await expect(db.as(coach, `select public.admin_approve_player_claim($1, $2, 'ok ok')`, [claim.claim_id, playerId])).rejects.toThrow();
    await db.as(admin, `select public.admin_approve_player_claim($1, $2, 'riconosciuto')`, [claim.claim_id, playerId], 'aal2');
    await db.as(student, `select public.save_my_player_profile('Freccia', null, null, null, null, null)`);
    expect(await roster(fan)).toHaveLength(0);
    await expect(db.as(student, `select public.set_my_publication(true, true, $1)`, [DOC])).rejects.toThrow();
    await db.as(admin, `select public.admin_set_publication_allowed($1, true, 'liberatoria raccolta')`, [playerId], 'aal2');
    expect(await roster(fan)).toHaveLength(0);
    await db.as(student, `select public.set_my_publication(true, true, $1)`, [DOC]);
    expect((await roster(fan))[0]).toMatchObject({ display_name: 'Freccia' });
  });

  it('la foto richiede il consenso e sparisce alla revoca', async () => {
    const path = `${playerId}/11111111-1111-1111-1111-111111111111.jpg`;
    const upload = () => db.as(student, `insert into storage.objects (bucket_id, name, owner_id) values ('player-photos', $1, $2)`, [path, student]);
    await expect(upload()).rejects.toThrow(/row-level security/);
    await db.as(student, `select public.set_my_photo_consent(true, $1)`, [DOC]);
    await upload();
    await db.as(student, `select public.set_my_photo_path($1)`, [path]);
    expect(await db.as(fan, `select * from storage.objects`)).toHaveLength(1);
    await db.as(student, `select public.set_my_photo_consent(false, $1)`, [DOC]);
    expect(await db.as(fan, `select * from storage.objects`)).toHaveLength(0);
    expect((await roster(fan))[0].photo_path).toBeNull();
  });

  it('un altro utente non può caricare nella cartella del giocatore', async () => {
    await db.as(student, `select public.set_my_photo_consent(true, $1)`, [DOC]);
    await expect(db.as(fan, `insert into storage.objects (bucket_id, name, owner_id) values ('player-photos', $1, $2)`,
      [`${playerId}/22222222-2222-2222-2222-222222222222.jpg`, fan])).rejects.toThrow(/row-level security/);
  });
});

describe('capitano', () => {
  it('richiede il ruolo, convoca e scrive solo alla squadra; la revoca toglie i poteri', async () => {
    await db.as(student, `select public.request_role('captain', 'Vorrei guidare la squadra')`);
    const [req] = await db.as<{ id: string }>(admin, `select id from public.admin_list_role_requests('pending')`, [], 'aal2');
    await db.as(admin, `select public.admin_decide_role_request($1, true, 'approvato')`, [req.id], 'aal2');
    const [{ id: match }] = await db.as<{ id: string }>(coach,
      `select public.create_match('Liceo Y', true, 'Torneo', now() + interval '4 days', null, false) as id`);
    await db.as(student, `select public.set_callups($1, array[$2]::uuid[])`, [match, playerId]);
    await db.as(student, `select public.respond_callup($1, true)`, [match]);
    expect((await db.as<{ status: string }>(student, `select status from public.list_callups($1)`, [match]))[0].status).toBe('confirmed');
    await db.as(student, `select public.post_announcement('Ritrovo', 'Un quarto d''ora prima', 'team')`);
    await expect(db.as(student, `select public.post_announcement('Tutti', 'Messaggio a tutti', 'all')`)).rejects.toThrow(/coach/);
    await expect(db.as(student, `select public.create_player('Altro', 3::smallint, 'DEF', null)`)).rejects.toThrow();
    await db.as(admin, `select public.admin_set_role($1, 'captain', false)`, [student], 'aal2');
    await expect(db.as(student, `select public.set_callups($1, array[]::uuid[])`, [match])).rejects.toThrow(/capitano e staff/);
  });
});

describe('funzioni amministrative', () => {
  it('nessuna funzione admin_* è utilizzabile da un coach o da un admin senza secondo fattore', async () => {
    const fns = await db.admin<{ name: string; args: string }>(
      `select proname as name, pg_get_function_identity_arguments(oid) as args
       from pg_proc where pronamespace = 'public'::regnamespace and proname like 'admin\\_%'`);
    expect(fns.length).toBeGreaterThan(12);
    for (const fn of fns) {
      const nulls = fn.args === '' ? '' : fn.args.split(', ').map((a) => `null::${a.slice(a.indexOf(' ') + 1)}`).join(', ');
      const sql = `select * from public.${fn.name}(${nulls})`;
      await expect(db.as(coach, sql), `${fn.name} (coach)`).rejects.toThrow(/amministrator|permission denied/);
      await expect(db.as(admin, sql, [], 'aal1'), `${fn.name} (aal1)`).rejects.toThrow(/due fattori/);
    }
  });

  it('le letture della console funzionano con il secondo fattore', async () => {
    for (const sql of [`select * from public.admin_overview()`, `select * from public.admin_list_users('', 10, 0)`,
      `select * from public.admin_audit_log(10, 0)`, `select * from public.admin_list_publication()`,
      `select * from public.admin_list_point_rules()`, `select * from public.admin_list_reports('open')`,
      `select * from public.admin_list_deletion_requests()`]) {
      await expect(db.as(admin, sql, [], 'aal2'), sql).resolves.toBeDefined();
    }
  });
});
