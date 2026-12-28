// @vitest-environment node
// Centro partita, Fantacalcio, Fan-Cam e spazio personale: regole e permessi nel database.
import { beforeAll, describe, expect, it } from 'vitest';
import { LocalDb } from './localDb';

let db: LocalDb;
let admin: string;
let coach: string;
let ana: string;
let bob: string;
let match: string;
const ids: Record<string, string> = {};
const users: Record<string, string> = {};
const DOC = '2026-12-06-v1';
const SQUAD = [['g1', 'GK'], ['g2', 'GK'], ['d1', 'DEF'], ['d2', 'DEF'], ['m1', 'MID'], ['m2', 'MID'], ['m3', 'MID'], ['f1', 'FWD'], ['f2', 'FWD']];

const one = async <T>(as: string | null, sql: string, params: unknown[] = []) =>
  (await db.as<{ v: T }>(as, sql, params))[0].v;
const state = (as: string) => one<any>(as, `select public.fantasy_state() as v`);
const standings = (as: string) => one<any>(as, `select public.fantasy_standings() as v`);
const save = (as: string, name: string, starters: string[], bench: string[], captain = starters[4], vice = starters[2], module = '1-2-1') =>
  db.as(as, `select public.fantasy_save_team($1, $2, $3::uuid[], $4::uuid[], $5, $6)`,
    [name, module, starters.map((k) => ids[k]), bench.map((k) => ids[k]), ids[captain], ids[vice]]);
const event = (kind: string, player: string, related: string | null = null, minute = 10) =>
  one<string>(coach, `select public.add_match_event($1, $2::smallint, $3, $4, $5) as v`,
    [match, minute, kind, ids[player], related ? ids[related] : null]);

const STARTERS = ['g1', 'd1', 'm1', 'm2', 'f1'];
const BENCH = ['m3', 'g2'];

beforeAll(async () => {
  db = await LocalDb.create();
  admin = await db.user('Preside', ['admin']);
  coach = await db.user('Mister', ['coach']);
  ana = await db.user('Ana');
  bob = await db.user('Bob');
  let n = 1;
  for (const [key, role] of SQUAD) {
    users[key] = await db.user(`P_${key}`);
    ids[key] = await one<string>(coach, `select public.create_player($1, $2::smallint, $3, null) as v`, [`Giocatore ${key}`, n++, role]);
    await db.admin(`update football.players set user_id = $1, publication_allowed = true where id = $2`, [users[key], ids[key]]);
    await db.admin(`insert into football.player_profiles (player_id, sports_name, is_published, published_at) values ($1, $2, true, now())`, [ids[key], key]);
  }
  match = await one<string>(coach, `select public.create_match('Liceo Y', true, 'Torneo', now() + interval '2 days', null, false) as v`);
}, 120_000);

describe('fantacalcio: partecipazione e squadra', () => {
  it('prima della stagione è chiuso e solo lo staff la apre', async () => {
    expect((await state(ana)).season).toBeNull();
    const sql = `select public.fantasy_create_season('Inverno', 5::smallint, 3::smallint, 100::smallint, 2, 1::smallint)`;
    await expect(db.as(ana, sql)).rejects.toThrow(/staff/);
    await expect(db.as(null, sql)).rejects.toThrow(/permission denied/);
    await db.as(coach, sql);
    expect((await state(ana)).season.format).toBe(5);
  });

  it('un calciatore compare solo dopo il suo consenso', async () => {
    const list = (k: string) => db.as(coach, `select public.fantasy_set_listing($1, 10::smallint, true, null)`, [ids[k]]);
    await expect(list('g1')).rejects.toThrow(/autorizzato/);
    for (const [key] of SQUAD) {
      await db.as(users[key], `select public.fantasy_set_opt_in(true, $1)`, [DOC]);
      await list(key);
    }
    await expect(db.as(ana, `select public.fantasy_set_opt_in(true, $1)`, [DOC])).rejects.toThrow(/collegato/);
    expect((await state(ana)).pool).toHaveLength(9);
  });

  it('le tabelle non sono leggibili né scrivibili direttamente', async () => {
    await expect(db.as(ana, `select * from fantasy.teams`)).rejects.toThrow(/permission denied/);
    await expect(db.as(ana, `insert into fantasy.player_scores values (gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), true, 20, '[]')`)).rejects.toThrow(/permission denied/);
    await expect(db.as(ana, `select fantasy.compute_match(gen_random_uuid(), gen_random_uuid())`)).rejects.toThrow(/permission denied/);
  });

  it('controlla modulo, ruoli, capitano, budget e nome', async () => {
    await expect(save(ana, 'Ana FC', STARTERS, BENCH, 'm1', 'm1')).rejects.toThrow(/capitano/);
    await expect(save(ana, 'Ana FC', STARTERS, BENCH, 'm1', 'd1', '2-1-1')).rejects.toThrow(/ruoli/);
    await expect(save(ana, 'Ana FC', ['g1', 'd1', 'm1', 'm1', 'f1'], [])).rejects.toThrow(/due volte/);
    await db.as(coach, `select public.fantasy_set_listing($1, 90::smallint, true, null)`, [ids.f1]);
    await expect(save(ana, 'Ana FC', STARTERS, BENCH)).rejects.toThrow(/Budget/);
    await db.as(coach, `select public.fantasy_set_listing($1, 10::smallint, true, null)`, [ids.f1]);
    await save(ana, 'Ana FC', STARTERS, BENCH);
    await expect(save(bob, 'ana fc', STARTERS, BENCH)).rejects.toThrow(/già usato/);
    await save(bob, 'Bob United', ['g2', 'd2', 'm2', 'm3', 'f2'], [], 'f2', 'd2');
  });

  it('a mercato chiuso si cambia la formazione ma non la rosa', async () => {
    await save(ana, 'Ana FC', STARTERS, ['g2', 'm3']);
    await expect(save(ana, 'Ana FC', STARTERS, ['m3', 'd2'])).rejects.toThrow(/mercato è chiuso/);
  });

  it('la finestra di mercato rispetta il limite di trasferimenti', async () => {
    await expect(db.as(ana, `select public.fantasy_open_window(now(), now() + interval '1 day')`)).rejects.toThrow(/staff/);
    const w = await one<string>(coach, `select public.fantasy_open_window(clock_timestamp(), now() + interval '1 day') as v`);
    await expect(save(ana, 'Ana FC', ['g1', 'd2', 'm1', 'm2', 'f2'], BENCH, 'm1', 'd2')).rejects.toThrow(/trasferimenti/);
    await save(ana, 'Ana FC', ['g1', 'd1', 'm1', 'm2', 'f2'], BENCH, 'm1', 'd1');
    expect((await state(ana)).window.used).toBe(1);
    await save(ana, 'Ana FC', STARTERS, BENCH);
    await db.as(coach, `select public.fantasy_close_window($1)`, [w]);
  });
});

describe('partita dal vivo e punteggi', () => {
  it('solo lo staff registra formazione ed eventi, a partita iniziata', async () => {
    const squad = `select public.set_match_squad($1, $2::uuid[], $3::uuid[])`;
    // m1 resta fuori: entra al suo posto m3 dalla panchina virtuale
    const params = [match, ['g1', 'd1', 'm2', 'f1', 'm3'].map((k) => ids[k]), [ids.d2, ids.f2]];
    await expect(db.as(ana, squad, params)).rejects.toThrow(/staff/);
    await db.as(coach, squad, params);
    await expect(event('goal', 'f1')).rejects.toThrow(/iniziata/);
    await db.as(coach, `select public.set_match_result($1, 'live', 0::smallint, 0::smallint)`, [match]);
    await expect(db.as(ana, `select public.add_match_event($1, 3::smallint, 'goal', $2)`, [match, ids.f1])).rejects.toThrow(/staff/);
    await expect(event('substitution', 'f1')).rejects.toThrow(/chi esce/);
    await event('goal', 'f1', 'm2', 5);
    await event('substitution', 'd1', 'd2', 40);
    await event('yellow', 'm2', null, 50);
    const wrong = await event('red', 'g1', null, 55);
    await db.as(coach, `select public.delete_match_event($1)`, [wrong]);
  });

  it('il centro partita mostra stato, campo, statistiche e reazioni', async () => {
    await db.as(coach, `select public.set_match_stat($1, 'shots', 7::smallint, 3::smallint)`, [match]);
    await expect(db.as(coach, `select public.set_match_stat($1, 'possession', 70::smallint, 70::smallint)`, [match])).rejects.toThrow(/100/);
    let c = await one<any>(ana, `select public.match_center($1) as v`, [match]);
    expect(c.status).toBe('live');
    expect(c.half).toBe(1);
    expect(c.can_manage).toBe(false);
    expect(c.events).toHaveLength(3);
    expect(c.squad.find((p: any) => p.player_id === ids.d1).on_field).toBe(false);
    expect(c.squad.find((p: any) => p.player_id === ids.d2).on_field).toBe(true);
    await db.as(ana, `select public.react_event($1, 'fire')`, [c.events[0].id]);
    await db.as(ana, `select public.react_event($1, 'applause')`, [c.events[0].id]);
    await expect(db.as(ana, `select public.react_event($1, 'insulto')`, [c.events[0].id])).rejects.toThrow(/check constraint/);
    c = await one<any>(ana, `select public.match_center($1) as v`, [match]);
    expect(c.events[0].reactions).toEqual({ applause: 1 });
    await expect(db.as(null, `select public.match_center($1)`, [match])).rejects.toThrow(/permission denied/);
  });

  it('si valida solo a partita conclusa e con eventi coerenti col risultato', async () => {
    const validate = (as: string) => db.as(as, `select public.fantasy_validate_match($1)`, [match]);
    await expect(validate(coach)).rejects.toThrow(/concluse/);
    await db.as(coach, `select public.set_match_result($1, 'finished', 0::smallint, 0::smallint)`, [match]);
    await expect(validate(coach)).rejects.toThrow(/superano il risultato/);
    await db.as(coach, `select public.set_match_result($1, 'finished', 1::smallint, 0::smallint)`, [match]);
    await expect(validate(ana)).rejects.toThrow(/staff/);
    // la formazione che conta è quella salvata prima del calcio d'inizio
    await db.admin(`update football.matches set kickoff_at = clock_timestamp(), predictions_close_at = clock_timestamp() where id = $1`, [match]);
    await validate(coach);
  });

  it('calcola bonus, sostituzione per ruolo e capitano', async () => {
    const s = await standings(ana);
    const pts = Object.fromEntries(s.players.map((p: any) => [p.name, p.points]));
    // f1: presenza 2 + gol 5 + vittoria 2 · m2: 2 + assist 3 - giallo 1 + 2 · g1: 2 + 2 + porta inviolata 3
    expect(pts).toMatchObject({ f1: 9, m2: 6, g1: 7, d1: 7, d2: 7, m3: 4, m1: 0 });
    // Ana: capitano f1 (x2); m1 assente, entra m3 → 7 + 7 + 6 + 18 + 4 = 42
    const mine = s.teams.find((t: any) => t.mine);
    expect(Number(mine.points)).toBe(42);
    expect(s.history[0].substitutions).toEqual([{ out: 'm1', in: 'm3' }]);
  });

  it('giornata, classe contro classe, andamento e premi sono calcolati dai dati reali', async () => {
    const i = await one<any>(ana, `select public.fantasy_insights() as v`);
    expect(i.round.top_players[0]).toMatchObject({ name: 'f1', points: 9 });
    expect(i.trend).toHaveLength(1);
    expect(Number(i.trend[0].total)).toBe(42);
    expect(i.trend[0].rank).toBeGreaterThanOrEqual(1);
    expect(i.classes[0]).toMatchObject({ label: '3B', teams: 2 });
    expect(i.records[0].points).toBe(9);
    const awards = await one<any>(ana, `select public.season_awards() as v`);
    expect(awards.find((a: any) => a.key === 'top_scorer')).toMatchObject({ name: 'f1', value: 1 });
    await expect(db.as(null, `select public.fantasy_insights()`)).rejects.toThrow(/permission denied/);
    await expect(db.as(null, `select public.season_awards()`)).rejects.toThrow(/permission denied/);
  });

  it('le correzioni sono tracciate, riservate allo staff e segnalano la rivalidazione', async () => {
    const adjust = (as: string) => db.as(as, `select public.fantasy_add_adjustment($1, $2, 2::smallint, 'rigore procurato, referto')`, [match, ids.m2]);
    await expect(adjust(ana)).rejects.toThrow(/staff/);
    await adjust(coach);
    expect((await standings(ana)).players.find((p: any) => p.name === 'm2').points).toBe(8);
    await event('yellow', 'f1', null, 60);
    const overview = await one<any>(coach, `select public.fantasy_staff_overview() as v`);
    expect(overview.matches[0].needs_review).toBe(true);
    await expect(db.as(coach, `select public.fantasy_set_rule('goal', 10::smallint)`)).rejects.toThrow(/validata/);
  });

  it('revocando il consenso il calciatore sparisce subito dal gioco', async () => {
    await db.as(users.f1, `select public.fantasy_set_opt_in(false, $1)`, [DOC]);
    const s = await standings(ana);
    expect(s.players.map((p: any) => p.name)).not.toContain('f1');
    expect(JSON.stringify(s.history)).toContain('Non partecipa più');
    expect((await state(ana)).team.gone).toEqual([ids.f1]);
    // sostituzione obbligata consentita a mercato chiuso, un cambio facoltativo no
    await expect(save(ana, 'Ana FC', ['g1', 'd2', 'm1', 'm2', 'f2'], BENCH, 'm1', 'd2')).rejects.toThrow(/mercato è chiuso/);
    await save(ana, 'Ana FC', ['g1', 'd1', 'm1', 'm2', 'f2'], BENCH, 'm1', 'd1');
  });

  it('lo staff può nascondere un nome inadatto', async () => {
    const team = (await standings(coach)).teams.find((t: any) => t.name === 'Bob United');
    await db.as(coach, `select public.fantasy_moderate_team($1, true)`, [team.team_id]);
    expect((await standings(ana)).teams.map((t: any) => t.name)).not.toContain('Bob United');
    expect((await standings(bob)).teams.find((t: any) => t.mine).hidden).toBe(true);
  });
});

describe('fanta-cav: leghe private', () => {
  it('si crea con un codice, si entra col codice e ognuno vede solo le proprie leghe', async () => {
    const code = await one<string>(ana, `select public.fantasy_create_league('Quarta A') as v`);
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    expect(await one<string | null>(bob, `select public.fantasy_join_league('ZZZZZZ') as v`)).toBeNull();
    expect(await one<string>(bob, `select public.fantasy_join_league($1) as v`, [code.toLowerCase()])).toBe('Quarta A');
    const mine = await one<any[]>(bob, `select public.fantasy_my_leagues() as v`);
    expect(mine).toHaveLength(1);
    expect(mine[0].code).toBeNull();
    expect(mine[0].members.map((m: any) => m.nickname).sort()).toEqual(['Ana', 'Bob']);
    expect(await one<any[]>(coach, `select public.fantasy_my_leagues() as v`)).toHaveLength(0);
    const owner = await one<any[]>(ana, `select public.fantasy_my_leagues() as v`);
    expect(owner[0].code).toBe(code);
    await expect(db.as(null, `select public.fantasy_my_leagues()`)).rejects.toThrow(/permission denied/);
  });

  it('limita i tentativi di codice, i membri vengono rimossi solo dal creatore', async () => {
    const lg = (await one<any[]>(ana, `select public.fantasy_my_leagues() as v`))[0];
    await expect(db.as(bob, `select public.fantasy_remove_member($1, 'Ana')`, [lg.id])).rejects.toThrow(/creato la lega/);
    await db.as(ana, `select public.fantasy_remove_member($1, 'Bob')`, [lg.id]);
    expect(await one<any[]>(bob, `select public.fantasy_my_leagues() as v`)).toHaveLength(0);
    for (let i = 0; i < 8; i++) await db.as(users.g1, `select public.fantasy_join_league('AAAAA' || $1::text)`, [String(2 + (i % 8))]);
    await expect(db.as(users.g1, `select public.fantasy_join_league('AAAAAA')`)).rejects.toThrow(/Troppi tentativi/);
  });

  it('chi crea la lega e la lascia la chiude', async () => {
    const lg = (await one<any[]>(ana, `select public.fantasy_my_leagues() as v`))[0];
    await db.as(ana, `select public.fantasy_leave_league($1)`, [lg.id]);
    expect(await one<any[]>(ana, `select public.fantasy_my_leagues() as v`)).toHaveLength(0);
  });
});

describe('fan-cam: permessi', () => {
  let live: string;
  const status = (as: string) => one<any>(as, `select public.fancam_status($1) as v`, [live]);
  const call = (as: string, fn: string) => db.as(as, `select public.${fn}`, [live]);

  beforeAll(async () => {
    live = await one<string>(coach, `select public.create_match('Liceo Z', true, 'Torneo', now() + interval '10 minutes', null, false) as v`);
  });

  it('abilita solo lo staff, con autorizzazioni descritte', async () => {
    const enable = (as: string, note: string) => db.as(as, `select public.fancam_enable($1, 'Bob', $2, 90::smallint, 1::smallint)`, [live, note]);
    await expect(enable(ana, 'liberatorie raccolte tutte')).rejects.toThrow(/staff/);
    await expect(enable(coach, 'ok')).rejects.toThrow(/autorizzazioni/);
    await enable(coach, 'liberatorie raccolte per entrambe le squadre');
    expect((await status(ana)).state).toBe('enabled');
    expect((await status(ana)).operator_name).toBeNull();
    expect((await status(ana)).authorization_note).toBeNull();
  });

  it('non parte senza l’interruttore pubblico dell’amministratore con secondo fattore', async () => {
    await expect(call(ana, `fancam_accept($1, 'v1')`)).rejects.toThrow(/operatore/);
    await call(bob, `fancam_accept($1, 'v1')`);
    await expect(call(bob, `fancam_start($1)`)).rejects.toThrow(/non sono attive/);
    const flip = `select public.admin_set_fancam_public(true, 'autorizzazione scritta della scuola, prot. di prova')`;
    await expect(db.as(coach, flip, [], 'aal2')).rejects.toThrow(/amministrator/);
    await expect(db.as(admin, flip, [], 'aal1')).rejects.toThrow(/due fattori/);
    await db.as(admin, flip, [], 'aal2');
    await expect(call(ana, `fancam_start($1)`)).rejects.toThrow(/operatore/);
    await call(bob, `fancam_start($1)`);
    expect((await status(ana)).state).toBe('live');
  });

  it('limita gli spettatori, accetta segnalazioni e si ferma subito', async () => {
    await call(ana, `fancam_join($1)`);
    await expect(call(coach, `fancam_join($1)`)).rejects.toThrow(/Posti esauriti/);
    const watch = (u: string) => one<boolean>(u, `select football.fancam_can_watch($1) as v`, [live]);
    const send = (u: string, ev: string) => one<boolean>(u, `select football.fancam_can_send($1, $2) as v`, [live, ev]);
    expect(await watch(ana)).toBe(true);
    expect(await watch(users.g1)).toBe(false);
    expect(await watch(coach)).toBe(true);
    expect(await send(bob, 'frame')).toBe(true);
    expect(await send(ana, 'frame')).toBe(false);
    expect(await send(coach, 'frame')).toBe(false);
    expect(await send(coach, 'stop')).toBe(true);
    expect(await one<string | null>(ana, `select football.fancam_topic('fancam:' || $1::text) as v`, [live])).toBe(live);
    expect(await one<string | null>(ana, `select football.fancam_topic('fancam:x; drop') as v`)).toBeNull();
    await call(ana, `fancam_report($1, 'si vede il pubblico')`);
    await expect(call(ana, `fancam_stop($1, 'x')`)).rejects.toThrow(/operatore e staff/);
    await call(coach, `fancam_stop($1, 'inquadratura sul pubblico')`);
    expect((await status(ana)).state).toBe('stopped');
    expect(await watch(ana)).toBe(false);
    expect(await send(bob, 'frame')).toBe(false);
    await expect(call(ana, `fancam_join($1)`)).rejects.toThrow(/Nessuna diretta/);
    await expect(call(bob, `fancam_start($1)`)).rejects.toThrow(/nuova abilitazione/);
  });
});

describe('spazio personale e chiusura account', () => {
  it('statistiche e calendario riguardano solo chi li chiede', async () => {
    expect((await one<any>(ana, `select public.my_stats() as v`)).points).toBe(0);
    const agenda = await db.as<{ kind: string }>(ana, `select kind from public.my_agenda()`);
    expect(agenda.map((a) => a.kind)).toContain('mvp');
    await expect(db.as(null, `select * from public.my_agenda()`)).rejects.toThrow(/permission denied/);
  });

  it('eliminando l’account spariscono squadra virtuale e reazioni', async () => {
    await db.as(ana, `select public.request_account_deletion('ELIMINA')`);
    expect((await standings(bob)).teams.map((t: any) => t.name)).not.toContain('Ana FC');
    const [req] = await db.as<{ id: string }>(admin, `select id from public.admin_list_deletion_requests()`, [], 'aal2');
    await db.as(admin, `select public.admin_execute_account_deletion($1, 'ELIMINA')`, [req.id], 'aal2');
    const [{ n }] = await db.admin<{ n: number }>(
      `select (select count(*) from fantasy.teams where user_id = $1) + (select count(*) from community.event_reactions where user_id = $1) as n`, [ana]);
    expect(Number(n)).toBe(0);
  });
});
