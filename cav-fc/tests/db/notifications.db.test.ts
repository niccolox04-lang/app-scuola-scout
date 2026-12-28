// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest';
import { LocalDb } from './localDb';

let db: LocalDb;
let admin: string;
let coach: string;
let player: string;
let fan: string;
let playerId: string;
const DOC = '2026-12-06-v1';

const titles = async (user: string) =>
  (await db.as<{ title: string }>(user, `select title from public.my_notifications(50)`)).map((r) => r.title);
const prefs = (user: string, email: boolean) =>
  db.as(user, `select public.set_notification_preferences(true, true, $1, $1, $1, $2)`, [email, DOC]);

beforeAll(async () => {
  db = await LocalDb.create();
  admin = await db.user('Admin1', ['admin']);
  coach = await db.user('Coach1', ['coach']);
  player = await db.user('Player1');
  fan = await db.user('Fan1');
  const [row] = await db.admin<{ id: string }>(
    `insert into football.players (display_name, user_id) values ('Player Uno', $1) returning id`, [player]);
  playerId = row.id;
}, 120_000);

describe('notifiche in-app', () => {
  it('una comunicazione a tutti avvisa gli altri, non chi scrive', async () => {
    await db.as(coach, `select public.post_announcement('Allenamento', 'Domani alle 15', 'all')`);
    expect(await titles(fan)).toContain('Allenamento');
    expect(await titles(player)).toContain('Allenamento');
    expect(await titles(coach)).not.toContain('Allenamento');
  });

  it('una comunicazione alla squadra non raggiunge i tifosi', async () => {
    await db.as(coach, `select public.post_announcement('Solo squadra', 'Portate le maglie', 'team')`);
    expect(await titles(player)).toContain('Solo squadra');
    expect(await titles(fan)).not.toContain('Solo squadra');
  });

  it('ognuno legge e segna solo le proprie', async () => {
    const [{ n }] = await db.as<{ n: number }>(fan, `select public.unread_notifications() as n`);
    expect(n).toBeGreaterThan(0);
    await db.as(fan, `select public.mark_notifications_read(null)`);
    const [after] = await db.as<{ n: number }>(fan, `select public.unread_notifications() as n`);
    const [other] = await db.as<{ n: number }>(player, `select public.unread_notifications() as n`);
    expect(after.n).toBe(0);
    expect(other.n).toBeGreaterThan(0);
    await expect(db.as(fan, `select * from community.notifications`)).rejects.toThrow(/permission denied/);
  });

  it('anonimi e client non possono usare le funzioni interne', async () => {
    await expect(db.as(null, `select * from public.my_notifications(5)`)).rejects.toThrow(/permission denied/);
    await expect(db.as(fan, `select community.notify($1, 'admin', 'x', 'y', null)`, [admin])).rejects.toThrow(/permission denied/);
    await expect(db.as(fan, `select * from public.service_claim_emails(5)`)).rejects.toThrow(/permission denied/);
    await expect(db.as(admin, `select * from public.service_claim_emails(5)`, [], 'aal2')).rejects.toThrow(/permission denied/);
  });

  it('eliminare una comunicazione ritira i relativi avvisi', async () => {
    const [{ id }] = await db.as<{ id: string }>(coach, `select public.post_announcement('Da ritirare', 'Testo errato', 'all') as id`);
    await db.as(coach, `select public.delete_announcement($1)`, [id]);
    expect(await titles(fan)).not.toContain('Da ritirare');
  });

  it('le richieste di adesione avvisano gli amministratori', async () => {
    await db.as(fan, `select public.set_player_intent('player')`);
    expect(await titles(admin)).toContain('Nuova richiesta giocatore');
    await db.as(fan, `select public.withdraw_my_participation()`);
  });
});

describe('preferenze e consensi email', () => {
  it('le email sono spente di default e non finisce nulla in coda', async () => {
    const [p] = await db.as<Record<string, boolean>>(player, `select * from public.get_notification_preferences()`);
    expect(p).toMatchObject({ inapp_announcements: true, email_announcements: false, email_callups: false, email_decisions: false });
    const [{ n }] = await db.admin<{ n: number }>(`select count(*)::int as n from community.email_outbox`);
    expect(n).toBe(0);
  });

  it('il consenso viene registrato, mette in coda e la revoca annulla', async () => {
    await prefs(player, true);
    await db.as(coach, `select public.post_announcement('Con email', 'Corpo del messaggio', 'all')`);
    const queued = await db.admin<{ status: string }>(`select status from community.email_outbox where user_id = $1`, [player]);
    expect(queued).toEqual([{ status: 'pending' }]);
    await prefs(player, false);
    const after = await db.admin<{ status: string }>(`select status from community.email_outbox where user_id = $1`, [player]);
    expect(after).toEqual([{ status: 'cancelled' }]);
    const log = await db.admin<{ action: string }>(
      `select action from football.consent_log where user_id = $1 and kind = 'email_announcements' order by id`, [player]);
    expect(log.map((r) => r.action)).toEqual(['grant', 'revoke']);
  });

  it('solo il servizio di invio preleva l’indirizzo e chiude la voce', async () => {
    await prefs(fan, true);
    await db.as(coach, `select public.post_announcement('Per il fan', 'Corpo del messaggio', 'all')`);
    await db.pg.exec('set role service_role');
    try {
      const claimed = (await db.pg.query<{ id: number; email: string }>(`select * from public.service_claim_emails(10)`)).rows;
      expect(claimed.map((r) => r.email)).toEqual(['fan1@lcavour.it']);
      await db.pg.query(`select public.service_mark_email($1, true, null)`, [claimed[0].id]);
      expect((await db.pg.query(`select * from public.service_claim_emails(10)`)).rows).toHaveLength(0);
    } finally {
      await db.pg.exec('reset role');
    }
  });
});

describe('convocazioni e ruoli', () => {
  it('convocazione, rinvio e decisione sul ruolo avvisano la persona giusta', async () => {
    const [home] = await db.admin<{ id: string }>(`insert into football.teams (name, is_cavour) values ('Cavour', true) returning id`);
    const [away] = await db.admin<{ id: string }>(`insert into football.teams (name) values ('Avversari') returning id`);
    const [match] = await db.admin<{ id: string }>(
      `insert into football.matches (home_team_id, away_team_id, competition, kickoff_at, predictions_close_at)
       values ($1, $2, 'Torneo', now() + interval '3 days', now() + interval '2 days') returning id`, [home.id, away.id]);
    await db.as(coach, `select public.set_callups($1, array[$2]::uuid[])`, [match.id, playerId]);
    expect(await titles(player)).toContain('Sei nella lista dei convocati');
    await db.admin(`update football.matches set status = 'postponed' where id = $1`, [match.id]);
    expect(await titles(player)).toContain('Partita rinviata');
    await db.as(admin, `select public.admin_set_role($1, 'captain', true)`, [player], 'aal2');
    expect(await titles(player)).toContain('Nuovo ruolo: Capitano');
    await db.as(admin, `select public.admin_set_role($1, 'captain', false)`, [player], 'aal2');
    expect(await titles(player)).toContain('Ruolo rimosso: Capitano');
  });
});

describe('sondaggi (percorso staff)', () => {
  it('un tifoso non crea sondaggi; il coach sì e il voto viene contato', async () => {
    await expect(db.as(fan, `select public.create_poll('Maglia?', array['Blu','Oro'], now() + interval '1 day')`)).rejects.toThrow(/staff/);
    await db.as(coach, `select public.create_poll('Maglia preferita?', array['Blu','Oro'], now() + interval '1 day')`);
    const [{ l }] = await db.as<{ l: Array<{ id: string; options: Array<{ id: string }> }> }>(fan, `select public.list_polls() as l`);
    await db.as(fan, `select public.cast_poll_vote($1, $2)`, [l[0].id, l[0].options[0].id]);
    const [{ l: after }] = await db.as<{ l: unknown }>(fan, `select public.list_polls() as l`);
    expect(JSON.stringify(after)).toContain('Blu');
  });
});
