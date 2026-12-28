// Prove complete contro il server locale: stesse migrazioni e stesse funzioni che vanno su Supabase.
import http from 'node:http';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import WebSocket from 'ws';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error modulo JavaScript
import { startServer } from '../../locale/server.mjs';
import { handler as avvisi } from '../../supabase/functions/avvisi/handler.ts';
import { resetSetup } from '../../supabase/functions/coach/handler.ts';
import { ask, resetProviders, slots } from '../../supabase/functions/coach/providers.ts';

const PORT = 55411; const AI = 55412;
let s: any; let anna: Player; let bruno: Player; let carla: Player; let ai: http.Server;
const seen: { path: string; body: string }[] = [];
interface Player { c: SupabaseClient; id: string; nick: string }

const client = () => createClient(s.url, s.key, { auth: { persistSession: false, autoRefreshToken: false }, realtime: { transport: WebSocket as any } });
const lastLink = async (email: string) => new URL((await s.db.query('select link from auth.local_mail where email=$1 order by id desc limit 1', [email])).rows[0].link);
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

async function rpc(p: Player | { c: SupabaseClient }, name: string, args = {}): Promise<any> {
  const { data, error } = await p.c.rpc(name, args);
  if (error) throw new Error(`${error.code}: ${error.message}`);
  return data;
}
async function newPlayer(nick: string): Promise<Player> {
  const c = client(); const email = `${nick.toLowerCase()}@lcavour.it`;
  await c.auth.signUp({ email, password: 'password-di-prova' });
  const { data } = await c.auth.verifyOtp({ token_hash: (await lastLink(email)).searchParams.get('token_hash')!, type: 'email' });
  await rpc({ c }, 'save_profile', { p_nickname: nick, p_year: 3, p_section: 'B', p_staff: false, p_piece: 'n', p_color: 'viola', p_goal: 40, p_start_world: 2, p_in_rankings: true, p_accept_privacy: true });
  return { c, id: data.user!.id, nick };
}
const move = async (p: Player, game: string, uci: string, ply: number) => {
  const { data, error } = await p.c.functions.invoke('play-move', { body: { game, uci, ply } });
  return error ? { error: (await error.context.json()).error } : data;
};
async function play(w: Player, b: Player, game: string, list: string) { let st; let i = (await rpc(w, 'game_state', { p_game: game })).ply; for (const u of list.split(' ')) { st = await move(i % 2 ? b : w, game, u, i); if (st.error) throw new Error(`${u}: ${st.error}`); i++; } return st; }
async function pair(tc: string, variant = 'classica', rated = true) {
  const id = await rpc(anna, 'create_challenge', { p_nickname: 'bruno_b', p_tc: tc, p_variant: variant, p_rated: rated, p_color: 'w' });
  return rpc(bruno, 'answer_challenge', { p_id: id, p_accept: true }) as Promise<string>;
}

beforeAll(async () => {
  // finto fornitore IA: /rotto risponde 429, /strano dà testo non valido, /buono risponde bene
  ai = http.createServer(async (q, r) => {
    let body = ''; for await (const c of q) body += c; seen.push({ path: q.url!, body });
    const out = (st: number, j: unknown) => { r.writeHead(st, { 'Content-Type': 'application/json' }); r.end(JSON.stringify(j)); };
    if (q.url!.startsWith('/rotto')) return out(429, {});
    if (q.url!.startsWith('/strano')) return out(200, { choices: [{ message: { content: 'non è json' } }] });
    if (q.url!.endsWith('/models')) return out(200, { data: [{ id: 'mistral-small-uncensored' }, { id: 'mistral-small-2612' }] });
    if (['sparito', 'mistral-small-latest', 'mistral-medium-latest'].includes(JSON.parse(body).model)) return out(404, {});
    return out(200, { choices: [{ message: { content: '```json\n{"testo":"Sviluppa il cavallo.","mossa":"Nf6","idea":"Attacco e4."}\n```' } }] });
  }).listen(AI);
  const b = `http://localhost:${AI}`;
  s = await startServer({ port: PORT, quiet: true, env: { AI_ORDER: 'groq,cerebras,mistral', GROQ_API_KEY: 'a,b', GROQ_BASE_URL: `${b}/rotto`, CEREBRAS_API_KEY: 'c', CEREBRAS_BASE_URL: `${b}/strano`, MISTRAL_API_KEY: 'd', MISTRAL_BASE_URL: `${b}/buono`, MISTRAL_MODEL: 'sparito' } });
  anna = await newPlayer('Anna_A'); bruno = await newPlayer('Bruno_B'); carla = await newPlayer('Carla_C');
});
afterAll(async () => { await s.close(); ai.close(); });

describe('partite a giorni senza essere in linea insieme', () => {
  const EP = 'https://fcm.googleapis.com/fcm/send/prova';
  const giro = async (stato = 201) => {   // come il minuto dopo: la coda è matura e nessuno ha l'app aperta
    await s.db.query("update chess.push_queue set due_at = now() - interval '1 second'"); await s.db.query("update chess.profiles set last_seen_at = now() - interval '10 minutes'");
    const mandati: { url: string; h: Record<string, string>; body: unknown }[] = [];
    const r = await avvisi(s.fnEnv, (async (u: string, o: any) => { mandati.push({ url: u, h: o.headers, body: o.body }); return new Response(null, { status: stato }); }) as any)(new Request('http://x', { method: 'POST' }));
    expect(r.status).toBe(200); return mandati;
  };
  it('chi cerca una partita a 3 giorni resta in lista e chi arriva dopo la trova', async () => {
    const p = { p_tc: '3g', p_variant: 'classica', p_rated: true };
    expect((await rpc(anna, 'find_opponent', p)).waiting).toBe(true);
    await s.db.query("update chess.seeks set pinged_at = now() - interval '2 days', created_at = now() - interval '2 days'"); await rpc({ c: anna.c }, 'waiting');
    expect((await rpc(anna, 'waiting')).mine.tc).toBe('3g');
    const w = await rpc(bruno, 'waiting'); expect(w.mine).toBeNull(); expect(w.others).toEqual([{ tc: '3g', variant: 'classica', rated: true, n: 1 }]);
    const r = await rpc(bruno, 'find_opponent', p); expect(r.game).toBeTruthy();
    expect((await rpc(anna, 'waiting')).mine).toBeNull();
    const l = await rpc(anna, 'lobby'); expect(l.games.some((g: any) => g.id === r.game && g.days === 3)).toBe(true);
    const st = await rpc(anna, 'game_state', { p_game: r.game }); expect(st.leftMs).toBeGreaterThan(2.9 * 86400e3);
    await rpc(anna, 'game_action', { p_game: r.game, p_action: 'resign' });
  });
  it('avvisa solo chi deve muovere, senza dati della partita', async () => {
    await giro();   // crea la firma
    expect(await rpc(anna, 'push_key')).toMatch(/^[A-Za-z0-9_-]{87}$/);
    await expect(rpc(bruno, 'push_subscribe', { p_endpoint: 'http://localhost:1/x' })).rejects.toThrow('non può ricevere');
    await expect(rpc(bruno, 'push_subscribe', { p_endpoint: 'https://fcm.googleapis.com.evil.com/x' })).rejects.toThrow('non può ricevere');
    await rpc(anna, 'push_subscribe', { p_endpoint: `${EP}-anna` }); await rpc(bruno, 'push_subscribe', { p_endpoint: `${EP}-bruno` });
    const g = await pair('1g'); expect((await giro()).map((x) => x.url)).toEqual([`${EP}-anna`]);
    await move(anna, g, 'e2e4', 0); const m = await giro(); expect(m.map((x) => x.url)).toEqual([`${EP}-bruno`]);
    expect(m[0].body).toBeUndefined(); expect(m[0].h.Authorization).toMatch(/^vapid t=[\w-]+\.[\w-]+\.[\w-]{86}, k=/);
    expect(await giro()).toEqual([]);   // una volta sola
    await s.db.query("update chess.games set deadline = now() + interval '3 hours' where id = $1", [g]); await s.db.query('select chess.push_tick()');
    expect((await giro()).length).toBe(1); await s.db.query('select chess.push_tick()'); expect(await giro()).toEqual([]);   // un solo promemoria per mossa
    await rpc(bruno, 'game_action', { p_game: g, p_action: 'resign' });
  });
  it('chi ha l\'app aperta non viene disturbato; gli indirizzi non più validi spariscono', async () => {
    const id = await rpc(anna, 'create_challenge', { p_nickname: 'bruno_b', p_tc: '7g', p_variant: 'classica', p_rated: true, p_color: 'w' });
    await s.db.query("update chess.push_queue set due_at = now()"); await s.db.query('update chess.profiles set last_seen_at = now()');
    expect((await s.db.query('select public.push_take() j')).rows[0].j).toEqual([]);
    await rpc(anna, 'answer_challenge', { p_id: id, p_accept: false });
    const b = await rpc(anna, 'create_challenge', { p_nickname: 'bruno_b', p_tc: '7g', p_variant: 'classica', p_rated: true, p_color: 'w' });
    expect((await giro(410)).length).toBe(1); await rpc(anna, 'answer_challenge', { p_id: b, p_accept: false });
    expect((await s.db.query('select endpoint from chess.push_subs')).rows).toEqual([{ endpoint: `${EP}-anna` }]);
    await rpc(anna, 'push_unsubscribe', { p_endpoint: `${EP}-anna` }); expect((await s.db.query('select 1 from chess.push_subs')).rows.length).toBe(0);
    for (const f of ['push_take', 'push_keys', 'push_gone']) await expect(rpc(anna, f, f === 'push_gone' ? { p_ids: [] } : {})).rejects.toThrow('42501');
  });
});

describe('accesso', () => {
  it('rifiuta email fuori dal dominio, anche simili', async () => {
    for (const e of ['x@gmail.com', 'x@lcavour.it.evil.com', 'x@studenti.lcavour.it', 'x@evil-lcavour.it']) {
      expect((await client().auth.signUp({ email: e, password: 'password-di-prova' })).error, e).toBeTruthy();
    }
    expect((await s.db.query(`select count(*)::int n from auth.users where email not like '%@lcavour.it'`)).rows[0].n).toBe(0);
  });
  it('senza conferma non si entra; il link vale una volta sola', async () => {
    const c = client(); const email = 'dora@lcavour.it';
    const up = await c.auth.signUp({ email, password: 'password-di-prova' });
    expect(up.data.session).toBeNull();
    expect((await c.auth.signInWithPassword({ email, password: 'password-di-prova' })).error?.code).toBe('email_not_confirmed');
    const token_hash = (await lastLink(email)).searchParams.get('token_hash')!;
    expect((await c.auth.verifyOtp({ token_hash, type: 'email' })).error).toBeNull();
    expect((await client().auth.verifyOtp({ token_hash, type: 'email' })).error).toBeTruthy();
    // profilo incompleto: può leggere sé stesso ma non giocare
    expect((await rpc({ c }, 'me')).nickname).toBeNull();
    await expect(rpc({ c }, 'lobby')).rejects.toThrow('Completa prima');
  });
  it('non si può cambiare email verso un altro dominio', async () => {
    await expect(s.db.query(`update auth.users set email='x@gmail.com' where id='${anna.id}'`)).rejects.toThrow('istituzionale');
  });
  it('recupero password', async () => {
    const c = client(); await c.auth.resetPasswordForEmail('carla_c@lcavour.it');
    const l = await lastLink('carla_c@lcavour.it'); expect(l.pathname).toBe('/nuova-password');
    expect((await c.auth.verifyOtp({ token_hash: l.searchParams.get('token_hash')!, type: 'recovery' })).error).toBeNull();
    expect((await c.auth.updateUser({ password: 'password-nuova-1' })).error).toBeNull();
    expect((await client().auth.signInWithPassword({ email: 'carla_c@lcavour.it', password: 'password-nuova-1' })).error).toBeNull();
  });
  it('chi non ha fatto accesso non può chiamare nessuna funzione', async () => {
    const names = (await s.db.query(`select proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where nspname='public'`)).rows.map((r: any) => r.proname);
    expect(names.length).toBeGreaterThan(30);
    const open = (await s.db.query(`select proname, has_function_privilege('anon', p.oid, 'execute') a, has_function_privilege('authenticated', p.oid, 'execute') u from pg_proc p join pg_namespace n on n.oid=p.pronamespace where nspname='public'`)).rows;
    expect(open.filter((r: any) => r.a)).toEqual([]);
    expect(open.filter((r: any) => !r.u).map((r: any) => r.proname).sort()).toEqual(['ai_setup', 'commit_move', 'push_gone', 'push_keys', 'push_take']);
  });
  it('tabelle chiuse: RLS ovunque e nessun permesso diretto', async () => {
    const t = (await s.db.query(`select relname, relrowsecurity r, has_table_privilege('authenticated', c.oid, 'select,insert,update,delete') p from pg_class c join pg_namespace n on n.oid=c.relnamespace where nspname='chess' and relkind='r'`)).rows;
    expect(t.length).toBeGreaterThan(15); expect(t.filter((x: any) => !x.r || x.p)).toEqual([]);
  });
  it('nickname: niente doppioni o parole vietate', async () => {
    expect(await rpc(anna, 'nickname_available', { p_nickname: 'bruno_b' })).toBe(false);
    expect(await rpc(anna, 'nickname_available', { p_nickname: 'Admin1' })).toBe(false);
    expect(await rpc(anna, 'nickname_available', { p_nickname: 'Torre_7' })).toBe(true);
  });
});

describe('partite online', () => {
  it('abbina due giocatori, controlla turni e regole, assegna i punti', async () => {
    const q = { p_tc: '5+0', p_variant: 'classica', p_rated: true };
    expect((await rpc(anna, 'find_opponent', q)).waiting).toBe(true);
    expect((await rpc(carla, 'find_opponent', { ...q, p_tc: '10+0' })).waiting).toBe(true);   // tempo diverso: non si abbinano
    const { game } = await rpc(bruno, 'find_opponent', q);
    expect((await rpc(anna, 'find_opponent', q)).game).toBe(game);
    await rpc(carla, 'cancel_search');
    const st = await rpc(anna, 'game_state', { p_game: game });
    const [w, b] = st.color === 'w' ? [anna, bruno] : [bruno, anna];
    expect((await move(b, game, 'e7e5', 0)).error).toBe('Non è il tuo turno');
    expect((await move(w, game, 'e2e5', 0)).error).toBe('Mossa non consentita');
    expect((await move(carla, game, 'e2e4', 0)).error).toBe('Partita non trovata');
    expect((await w.c.rpc('commit_move', { p_game: game, p_user: w.id, p_ply: 0, p_uci: 'e2e5', p_san: 'x', p_fen: START, p_checks_w: 0, p_checks_b: 0, p_result: '1-0', p_reason: 'matto' })).error).toBeTruthy();
    const end = await play(w, b, game, 'e2e4 e7e5 d1h5 b8c6 f1c4 a7a6 b1c3 g8f6 h5f7');
    expect(end).toMatchObject({ status: 'finished', result: '1-0', reason: 'matto', delta: 20 });
    expect((await rpc(b, 'game_state', { p_game: game })).delta).toBe(-20);
    const me = await rpc(w, 'me');
    expect(me.ratings.lampo).toMatchObject({ rating: 1020, wins: 1 }); expect(me.streak).toBe(1); expect(me.badges).toContain('prima-vittoria');
    expect((await move(b, game, 'e8f7', 9)).error).toBe('La partita è finita');
  });
  it('il tempo scade sul server', async () => {
    const g = await pair('5+0'); await play(anna, bruno, g, 'e2e4 e7e5 g1f3');
    await s.db.query(`update chess.games set last_move_at = now() - interval '6 minutes', deadline = now() - interval '1 minute' where id='${g}'`);
    expect((await move(bruno, g, 'b8c6', 3)).error).toBe('La partita è finita');
    expect(await rpc(anna, 'game_state', { p_game: g })).toMatchObject({ result: '1-0', reason: 'tempo', blackMs: 0 });
  });
  it('orologio: scala solo il tempo di chi muove', async () => {
    const g = await pair('5+0'); await play(anna, bruno, g, 'e2e4 e7e5');
    await s.db.query(`update chess.games set last_move_at = now() - interval '10 seconds' where id='${g}'`);
    const st = await move(anna, g, 'g1f3', 2);
    expect(st.whiteMs).toBeGreaterThan(288_000); expect(st.whiteMs).toBeLessThan(290_400); expect(st.blackMs).toBe(300_000);
    await rpc(anna, 'game_action', { p_game: g, p_action: 'resign' });
  });
  it('tempo finito contro il re solo: patta', async () => {
    const g = await pair('5+0');
    await s.db.query(`update chess.games set fen='4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', ply=40, deadline=now() - interval '1 second' where id='${g}'`);
    expect((await rpc(anna, 'game_state', { p_game: g })).reason).toBe('tempo-patta');
  });
  it('partita mai iniziata: annullata senza punti', async () => {
    const g = await pair('3+2'); await s.db.query(`update chess.games set deadline=now() - interval '1 second' where id='${g}'`);
    await s.db.query('select chess.sweep()');
    expect(await rpc(anna, 'game_state', { p_game: g })).toMatchObject({ result: '*', reason: 'annullata', delta: 0 });
  });
  it('sfida a giorni: patta offerta e accettata, poi rivincita a colori invertiti', async () => {
    const g = await pair('3g'); await play(anna, bruno, g, 'd2d4 d7d5');
    expect((await rpc(anna, 'lobby')).games.find((x: any) => x.id === g)).toMatchObject({ myTurn: true, days: 3, category: 'giorni' });
    expect((await rpc(anna, 'game_action', { p_game: g, p_action: 'draw' })).drawOffer).toBe('me');
    expect((await rpc(bruno, 'game_state', { p_game: g })).drawOffer).toBe('other');
    expect(await rpc(bruno, 'game_action', { p_game: g, p_action: 'draw' })).toMatchObject({ result: '1/2-1/2', reason: 'accordo' });
    await rpc(anna, 'game_action', { p_game: g, p_action: 'rematch' });
    const r = (await rpc(bruno, 'game_action', { p_game: g, p_action: 'rematch' })).rematchId;
    expect((await rpc(anna, 'game_state', { p_game: r })).color).toBe('b');
    await rpc(anna, 'game_action', { p_game: r, p_action: 'resign' });
  });
  it('varianti: re della collina e tre scacchi', async () => {
    const g = await pair('10+0', 'collina');
    expect(await play(anna, bruno, g, 'e2e4 a7a6 e1e2 a6a5 e2e3 a5a4 e3d4')).toMatchObject({ result: '1-0', reason: 'collina', rated: false });
    const t = await pair('10+0', 'tre-scacchi');
    expect(await play(anna, bruno, t, 'e2e4 e7e5 d1h5 b8c6 h5f7 e8f7 f1c4 d7d5 c4d5')).toMatchObject({ reason: 'tre-scacchi', result: '1-0' });
  });
  it('sfide: non si accettano quelle altrui, bacheca aperta a tutti', async () => {
    const id = await rpc(anna, 'create_challenge', { p_nickname: 'Bruno_B', p_tc: '1g', p_variant: 'classica', p_rated: false, p_color: 'r' });
    await expect(rpc(carla, 'answer_challenge', { p_id: id, p_accept: true })).rejects.toThrow('non è per te');
    expect((await rpc(bruno, 'lobby')).incoming).toHaveLength(1);
    await rpc(bruno, 'answer_challenge', { p_id: id, p_accept: false });
    await rpc(anna, 'create_challenge', { p_nickname: null, p_tc: '10+0', p_variant: 'cavalli', p_rated: true, p_color: 'b' });
    const board = (await rpc(carla, 'lobby')).board; expect(board[0]).toMatchObject({ rated: false, color: 'w', variant: 'cavalli' });
    const g = await rpc(carla, 'answer_challenge', { p_id: board[0].id, p_accept: true });
    expect((await rpc(carla, 'game_state', { p_game: g })).color).toBe('w');
    await rpc(carla, 'game_action', { p_game: g, p_action: 'resign' });
    await expect(rpc(anna, 'create_challenge', { p_nickname: 'Anna_A', p_tc: '1g', p_variant: 'classica', p_rated: false, p_color: 'r' })).rejects.toThrow('te stesso');
  });
  it('messaggi: solo quelli pronti e non troppi', async () => {
    const g = await pair('10+0');
    await expect(rpc(anna, 'send_reaction', { p_game: g, p_code: 'testo libero' })).rejects.toThrow('non valido');
    for (let i = 0; i < 5; i++) await rpc(anna, 'send_reaction', { p_game: g, p_code: 'ciao' });
    await expect(rpc(anna, 'send_reaction', { p_game: g, p_code: 'ciao' })).rejects.toThrow('Aspetta');
    await rpc(anna, 'game_action', { p_game: g, p_action: 'resign' });
  });
  it('tempo reale: arriva solo sul proprio canale', async () => {
    const got: string[] = [];
    const { data } = await bruno.c.auth.getSession(); await bruno.c.realtime.setAuth(data.session!.access_token);
    const ok = await new Promise((r) => bruno.c.channel(`user:${bruno.id}`, { config: { private: true } }).on('broadcast', { event: '*' }, (m) => got.push(m.event)).subscribe((x) => { if (x !== 'CLOSED') r(x); }));
    expect(ok).toBe('SUBSCRIBED');
    const bad = await new Promise((r) => bruno.c.channel(`user:${anna.id}`, { config: { private: true } }).subscribe((x) => r(x)));
    expect(bad).toBe('CHANNEL_ERROR');
    const g = await pair('10+0'); await play(anna, bruno, g, 'e2e4');
    await expect.poll(() => got, { timeout: 5000 }).toEqual(expect.arrayContaining(['lobby', 'start', 'game']));
    await rpc(anna, 'game_action', { p_game: g, p_action: 'resign' }); await bruno.c.removeAllChannels();
  });
  it('torneo: abbinamento interno, punti e doppio dalla terza vittoria di fila', async () => {
    const t = await rpc(anna, 'create_tournament', { p_tc: '3+2', p_starts_in_min: 0, p_minutes: 30 });
    await expect(rpc(bruno, 'find_opponent', { p_tc: '3+2', p_variant: 'classica', p_rated: true, p_tournament: t })).rejects.toThrow('Iscriviti');
    await rpc(bruno, 'join_tournament', { p_id: t, p_join: true });
    for (let i = 0; i < 3; i++) {
      await s.db.query(`update chess.seeks set created_at = now() - interval '1 minute'`);
      const a = { p_tc: '3+2', p_variant: 'classica', p_rated: true, p_tournament: t };
      await rpc(anna, 'find_opponent', a); await s.db.query(`update chess.seeks set created_at = now() - interval '1 minute'`);
      const { game } = await rpc(bruno, 'find_opponent', a);
      const st = await rpc(anna, 'game_state', { p_game: game });
      await play(st.color === 'w' ? anna : bruno, st.color === 'w' ? bruno : anna, game, 'e2e4 e7e5');
      await rpc(bruno, 'game_action', { p_game: game, p_action: 'resign' });
    }
    expect((await rpc(anna, 'tournament_state', { p_id: t })).players[0]).toMatchObject({ score: 8, wins: 3, fire: true, me: true });
  });
});

describe('allenamento', () => {
  it('lezioni: livelli in ordine, punti pieni una volta sola, esame apre il mondo dopo', async () => {
    await expect(rpc(carla, 'complete_lesson', { p_lesson: 't2-torre', p_level: 2, p_accuracy: 90 })).rejects.toThrow('livello precedente');
    const a = await rpc(carla, 'complete_lesson', { p_lesson: 't2-torre', p_level: 1, p_accuracy: 100 });
    expect(a).toMatchObject({ first: true, badges: ['primo-passo'] }); expect(a.xp).toBeGreaterThanOrEqual(20);
    expect((await rpc(carla, 'complete_lesson', { p_lesson: 't2-torre', p_level: 1, p_accuracy: 80 })).first).toBe(false);
    await rpc(carla, 'complete_lesson', { p_lesson: 't2-esame', p_level: 1, p_accuracy: 80 });
    expect((await rpc(carla, 'me')).startWorld).toBe(3);
    await expect(rpc(carla, 'complete_lesson', { p_lesson: 'x; drop', p_level: 1, p_accuracy: 80 })).rejects.toThrow('non valida');
  });
  it('tetto giornaliero ai punti delle lezioni', async () => {
    const before = (await rpc(carla, 'me')).xp;
    for (let i = 0; i < 90; i++) await rpc(carla, 'complete_lesson', { p_lesson: 't2-torre', p_level: 1, p_accuracy: 100 });
    expect((await rpc(carla, 'me')).xp - before).toBeLessThanOrEqual(400);
  });
  it('tattiche: il punteggio cambia solo la prima volta', async () => {
    const a = await rpc(carla, 'record_puzzle', { p_puzzle: '00008', p_theme: 'forchetta', p_rating: 1200, p_ok: true });
    expect(a.delta).toBeGreaterThan(20);
    expect((await rpc(carla, 'record_puzzle', { p_puzzle: '00008', p_theme: 'forchetta', p_rating: 1200, p_ok: true })).delta).toBe(0);
    expect((await rpc(carla, 'puzzle_stats')).themes.forchetta).toEqual({ n: 1, ok: 1 });
  });
  it('serie: continua, si salva con lo scudo, si azzera', async () => {
    const set = (d: number, f: number) => s.db.query(`update chess.profiles set streak=5, freezes=${f}, streak_day=chess.today()-${d} where id='${carla.id}'`);
    const go = async () => { await s.db.query(`delete from chess.activity where user_id='${carla.id}'`); await rpc(carla, 'save_record', { p_mode: 'assalto', p_score: 5 }); return rpc(carla, 'me'); };
    await set(1, 1); expect(await go()).toMatchObject({ streak: 6, freezes: 1 });
    await set(2, 1); expect(await go()).toMatchObject({ streak: 6, freezes: 0 });
    await set(4, 1); expect(await go()).toMatchObject({ streak: 1 });
  });
  it('missioni: tre al giorno, con premio automatico', async () => {
    const all = (await s.db.query(`select d::date d, count(*)::int n from generate_series('2027-01-01'::date, '2027-03-01'::date, '1 day') d, lateral chess.missions(d::date) group by 1`)).rows;
    expect(all.every((x: any) => x.n === 3)).toBe(true);
    expect((await rpc(carla, 'me')).missions).toHaveLength(3);
  });
  it('ripasso: gli errori tornano dopo 1, 3, 7 giorni', async () => {
    await rpc(carla, 'add_reviews', { p_items: [{ fen: START, solutions: ['e2e4'], line: ['e2e4'], played: 'a2a3', theme: 'partita' }] });
    const r = await rpc(carla, 'my_reviews'); expect(r.dueCount).toBe(1);
    expect((await rpc(carla, 'answer_review', { p_id: r.due[0].id, p_ok: true })).box).toBe(1);
    expect(await rpc(carla, 'my_reviews')).toMatchObject({ dueCount: 0, learning: 1 });
    expect((await rpc(anna, 'my_reviews')).learning).toBe(0);
    await expect(rpc(carla, 'add_reviews', { p_items: [{ fen: 'x', solutions: [] }] })).rejects.toThrow('non validi');
  });
  it('partite contro il motore', async () => {
    const r = await rpc(carla, 'save_solo_game', { p_opponent: 'bot-argo', p_color: 'w', p_fen_start: START, p_moves: ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6', 'h5f7', 'a7a6'], p_result: '1-0' });
    expect((await rpc(carla, 'solo_history')).beaten).toEqual(['bot-argo']);
    expect((await rpc(carla, 'solo_game', { p_id: r.id })).moves).toHaveLength(8);
    await expect(rpc(anna, 'solo_game', { p_id: r.id })).rejects.toThrow('non trovata');
  });
});

describe('allenatore IA', () => {
  const chat = { task: 'chat', fen: START, color: 'w', moves: [], question: 'Che piano ho?' };
  it('passa al fornitore successivo e sceglie un modello che esiste', async () => {
    resetProviders(); seen.length = 0;
    const { data } = await carla.c.functions.invoke('coach', { body: chat });
    expect(data).toMatchObject({ available: true, provider: 'mistral', text: 'Sviluppa il cavallo.' });
    expect(seen.map((x) => x.path)).toEqual(['/rotto/chat/completions', '/rotto/chat/completions', '/strano/chat/completions', '/buono/chat/completions', '/buono/chat/completions', '/buono/chat/completions', '/buono/models', '/buono/chat/completions']);
    expect(JSON.parse(seen.at(-1)!.body).model).toBe('mistral-small-2612');   // mai un modello senza protezioni
    const sent = seen.map((x) => x.body).join(''); expect(sent).not.toMatch(/Carla|lcavour|3B/i);
  });
  it('la mossa del Maestro deve essere legale', async () => {
    const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    expect((await carla.c.functions.invoke('coach', { body: { task: 'play', fen, moves: ['e4'], best: ['Nf6 +0.2'] } })).data.move).toBe('Nf6');
    expect((await carla.c.functions.invoke('coach', { body: { task: 'play', fen: START, moves: [], best: [] } })).data.available).toBe(false);
  });
  it('niente aiuti durante una partita online', async () => {
    const live = await pair('10+0');
    const { error } = await anna.c.functions.invoke('coach', { body: chat }); expect((await error.context.json()).error).toContain('Durante una partita online');
    await rpc(anna, 'game_action', { p_game: live, p_action: 'resign' });
    const slow = await pair('7g'); await play(anna, bruno, slow, 'e2e4');
    const fen = (await rpc(anna, 'game_state', { p_game: slow })).fen;
    expect((await anna.c.functions.invoke('coach', { body: { ...chat, fen } })).error).toBeTruthy();
    expect((await anna.c.functions.invoke('coach', { body: chat })).data.available).toBe(true);
    await rpc(anna, 'game_action', { p_game: slow, p_action: 'resign' });
  });
  it('serve l\'accesso e c\'è un limite giornaliero', async () => {
    expect((await client().functions.invoke('coach', { body: chat })).error).toBeTruthy();
    await s.db.query(`update chess.ai_usage set used=120 where user_id='${carla.id}'`);
    const { error } = await carla.c.functions.invoke('coach', { body: chat }); expect((await error.context.json()).error).toContain('Per oggi');
  });
});

describe('fornitori IA', () => {
  it('legge chiavi singole e multiple, senza doppioni; Cloudflare vuole anche l\'account', () => {
    const e = (o: Record<string, string>) => (n: string) => o[n];
    expect(slots(e({ GROQ_API_KEYS: 'a, b,a', GROQ_API_KEY: 'a', ZAI_API_KEYS: 'z', CLOUDFLARE_API_KEYS: 'c' })).map((x) => x.tag)).toEqual(['groq#1', 'groq#2', 'zai#1']);
    expect(slots(e({ CLOUDFLARE_API_KEYS: 'c', CLOUDFLARE_ACCOUNT_ID: 'acc' }))[0].url).toBe('https://api.cloudflare.com/client/v4/accounts/acc/ai/v1');
    expect(slots(e({ GROQ_API_KEY: 'a', ZAI_API_KEY: 'z' }), ['groq']).map((x) => x.p.id)).toEqual(['zai']);
  });
  it('il testo degli studenti va solo ai fornitori scelti per riceverlo', async () => {
    resetProviders(); seen.length = 0;
    const e = (n: string) => ({ AGNES_API_KEY: 'x', AGNES_BASE_URL: `http://localhost:${AI}/buono` } as Record<string, string>)[n];
    expect(await ask(e, 's', 'u', (j) => j, { testo: true })).toBeNull(); expect(seen).toEqual([]);
    expect((await ask(e, 's', 'u', (j) => j))?.provider).toBe('agnes');
  });
});

describe('centro di amministrazione', () => {
  const elenco = (e: string) => s.db.query("insert into chess.config values ('admin_email', $1) on conflict (name) do update set value = excluded.value", [e]);
  const NOMI = ['admin_overview', 'admin_users', 'admin_games', 'admin_log', 'admin_ai_test'];
  it('chiuso a chi non è amministratore', async () => {
    await s.db.query("update chess.profiles set role='student'");
    for (const f of NOMI) await expect(rpc(anna, f)).rejects.toThrow('Non autorizzato');
    await expect(rpc(anna, 'admin_user', { p_id: bruno.id })).rejects.toThrow('Non autorizzato'); await expect(rpc(anna, 'admin_settings', { p_values: { ia: false } })).rejects.toThrow('Non autorizzato');
    await expect(rpc(anna, 'admin_remove', { p_kind: 'partita', p_id: bruno.id })).rejects.toThrow('Non autorizzato'); await expect(rpc(anna, 'admin_action', { p_action: 'make-admin', p_user: anna.id })).rejects.toThrow('Non autorizzato');
    expect((await anna.c.functions.invoke('coach', { body: { task: 'prova-fornitori' } })).error).toBeTruthy();
    await expect(rpc(anna, 'ai_setup')).rejects.toThrow('42501');
  });
  it('cerca utenti, apre la scheda, dà e toglie il ruolo', async () => {
    await s.db.query(`update chess.profiles set role='admin' where id='${anna.id}'`); await expect(rpc(anna, 'admin_overview')).rejects.toThrow('Non autorizzato');   // scrivere il ruolo a mano non basta
    await elenco('Anna_A@lcavour.it');
    expect((await rpc(anna, 'admin_users', { p_query: 'bruno' })).rows.map((x: any) => x.card.nickname)).toEqual(['Bruno_B']);
    expect((await rpc(anna, 'admin_users', { p_query: '3b' })).total).toBeGreaterThan(2); expect((await rpc(anna, 'admin_users', { p_query: '%' })).total).toBe(0);
    expect((await rpc(anna, 'admin_users', { p_filter: 'admin' })).total).toBe(1);
    const u = await rpc(anna, 'admin_user', { p_id: bruno.id }); expect(u.email).toBe('bruno_b@lcavour.it'); expect(u.games.length).toBeGreaterThan(0);
    for (const a of ['make-admin', 'remove-admin']) await expect(rpc(anna, 'admin_action', { p_action: a, p_user: bruno.id })).rejects.toThrow('Azione non valida');
    await expect(rpc(anna, 'admin_settings', { p_values: { admin_email: 'bruno_b@lcavour.it' } })).rejects.toThrow('Impostazione non valida');
    await elenco('anna_a@lcavour.it, bruno_b@lcavour.it'); expect((await rpc(bruno, 'me')).admin).toBe(true); expect((await rpc(bruno, 'admin_overview')).players).toBeGreaterThan(0);
    await elenco('anna_a@lcavour.it'); expect((await rpc(bruno, 'me')).admin).toBe(false); await expect(rpc(bruno, 'admin_overview')).rejects.toThrow('Non autorizzato');
    await expect(rpc(anna, 'admin_action', { p_action: 'suspend', p_user: anna.id })).rejects.toThrow('tuo account');
    const l = await rpc(anna, 'admin_log'); expect(l[0]).toMatchObject({ actor: 'Anna_A', action: 'scheda', target: 'Bruno_B' }); expect(l.some((x: any) => x.action === 'scheda')).toBe(true);
  });
  it('avviso a tutti, iscrizioni chiuse, IA spenta e limite', async () => {
    await rpc(anna, 'admin_settings', { p_values: { avviso: '  Torneo   venerdì ', iscrizioni: false, ia_limite: 5 } }); expect((await rpc(bruno, 'me')).notice).toBe('Torneo venerdì');
    const { error } = await client().auth.signUp({ email: 'nuovo@lcavour.it', password: 'password-di-prova' }); expect(error).toBeTruthy();
    await rpc(anna, 'admin_settings', { p_values: { iscrizioni: true, avviso: '', ia: false } }); expect((await rpc(bruno, 'me')).notice).toBeNull(); resetSetup();
    const chat = { task: 'chat', fen: START, color: 'w', moves: [], question: 'Che piano ho?' };
    expect((await bruno.c.functions.invoke('coach', { body: chat })).data).toEqual({ available: false });
    await rpc(anna, 'admin_settings', { p_values: { ia: true, ia_spenti: ['groq'] } }); resetSetup(); resetProviders(); seen.length = 0;
    expect((await bruno.c.functions.invoke('coach', { body: chat })).data.available).toBe(true); expect(seen.some((x) => x.path.startsWith('/rotto'))).toBe(false);
    await rpc(anna, 'admin_settings', { p_values: { ia_spenti: [], ia_limite: 120 } }); resetSetup();
    for (const p of [{ ia_limite: -1 }, { avviso: 'x'.repeat(201) }, { push: 'x' }, { ia: 'no' }, { ia_spenti: ["a'"] }, []]) await expect(rpc(anna, 'admin_settings', { p_values: p })).rejects.toThrow('non valida');
  });
  it('prova le chiavi senza mostrarle', async () => {
    resetProviders(); const { data } = await anna.c.functions.invoke('coach', { body: { task: 'prova-fornitori' } });
    const g = data.fornitori.find((x: any) => x.id === 'groq'); expect(g.chiavi).toHaveLength(2); expect(g.chiavi[0]).toMatchObject({ n: 1, ok: false, motivo: 'Limite raggiunto, riprova tra poco' });
    expect(data.fornitori).toHaveLength(20); expect(JSON.stringify(data)).not.toMatch(/key|Bearer/i);
  });
  it('annulla partite e tornei, elimina un utente', async () => {
    const g = await pair('3g'); expect((await rpc(anna, 'admin_games')).games.some((x: any) => x.id === g)).toBe(true);
    await rpc(anna, 'admin_remove', { p_kind: 'partita', p_id: g }); expect(await rpc(anna, 'game_state', { p_game: g })).toMatchObject({ status: 'finished', result: '*' });
    const t = await rpc(bruno, 'create_tournament', { p_tc: '5+0', p_starts_in_min: 30, p_minutes: 60 }); await rpc(anna, 'admin_remove', { p_kind: 'torneo', p_id: t });
    expect((await rpc(anna, 'admin_games')).tournaments.some((x: any) => x.id === t)).toBe(false);
    const d = await newPlayer('Dario_D'); await rpc(anna, 'admin_action', { p_action: 'delete', p_user: d.id });
    expect((await s.db.query('select 1 from auth.users where id=$1', [d.id])).rows.length).toBe(0); await expect(rpc(d, 'me')).rejects.toThrow();
    await s.db.query("update chess.profiles set role='student'");
  });
});

describe('comunità e dati personali', () => {
  it('classifiche, ricerca e scheda', async () => {
    const w = await rpc(anna, 'leaderboard', { p_kind: 'settimana' }); expect(w[0].pos).toBe(1); expect(w.some((x: any) => x.me)).toBe(true);
    expect((await rpc(anna, 'leaderboard', { p_kind: 'classi' }))[0]).toMatchObject({ class: '3B', mine: true });
    for (const k of ['lampo', 'rapida', 'giorni', 'assalto']) expect(Array.isArray(await rpc(anna, 'leaderboard', { p_kind: k }))).toBe(true);
    expect((await rpc(anna, 'search_players', { p_query: 'car' }))[0].nickname).toBe('Carla_C');
    expect((await rpc(anna, 'search_players', { p_query: '' }))[0].nickname).toBeTruthy();
    const p = await rpc(anna, 'player_profile', { p_nickname: 'bruno_b' }); expect(p.versus.wins + p.versus.losses + p.versus.draws).toBeGreaterThan(3); expect(p.ratings.rapida).toHaveProperty('wins'); expect(p.ratings.tattiche).toBeUndefined();
    expect(JSON.stringify(p)).not.toContain('@');
  });
  it('chi esce dalle classifiche non compare agli altri', async () => {
    await s.db.query(`update chess.profiles set in_rankings=false where id='${bruno.id}'`);
    expect((await rpc(anna, 'leaderboard', { p_kind: 'settimana' })).some((x: any) => x.player.nickname === 'Bruno_B')).toBe(false);
    expect((await rpc(bruno, 'leaderboard', { p_kind: 'settimana' })).some((x: any) => x.me)).toBe(true);
  });
  it('amministrazione solo per chi ha il ruolo', async () => {
    await s.db.query("delete from chess.config where name = 'admin_email'");
    await rpc(anna, 'report_player', { p_nickname: 'Bruno_B', p_reason: 'nickname' });
    await expect(rpc(anna, 'admin_overview')).rejects.toThrow('Non autorizzato');
    await expect(rpc(anna, 'admin_action', { p_action: 'suspend', p_user: bruno.id })).rejects.toThrow('Non autorizzato');
    await s.db.query("insert into chess.config select 'admin_email', email from auth.users where id = $1 on conflict (name) do update set value = excluded.value", [carla.id]);
    const o = await rpc(carla, 'admin_overview'); expect(o.reports).toHaveLength(1);
    await rpc(carla, 'admin_action', { p_action: 'suspend', p_user: bruno.id, p_report: o.reports[0].id });
    await expect(rpc(bruno, 'me')).rejects.toThrow('sospeso');
    await rpc(carla, 'admin_action', { p_action: 'restore', p_user: bruno.id });
    expect((await rpc(bruno, 'me')).nickname).toBe('Bruno_B');
    expect((await s.db.query('select count(*)::int n from chess.audit where actor = (select id from chess.profiles where nickname = \'Carla_C\')')).rows[0].n).toBe(2);
  });
  it('scaricare i dati ed eliminare l\'account', async () => {
    expect((await rpc(bruno, 'export_my_data')).email).toBe('bruno_b@lcavour.it');
    const g = await pair('7g'); await play(anna, bruno, g, 'e2e4 e7e5');
    await expect(rpc(bruno, 'delete_my_account', { p_confirm: 'no' })).rejects.toThrow('ELIMINA');
    await rpc(bruno, 'delete_my_account', { p_confirm: 'ELIMINA' });
    expect(await rpc(anna, 'game_state', { p_game: g })).toMatchObject({ result: '1-0', reason: 'abbandono', black: { nickname: null } });
    const left = (await s.db.query(`select (select count(*) from auth.users where id='${bruno.id}')::int u, (select count(*) from chess.activity where user_id='${bruno.id}')::int a`)).rows[0];
    expect(left).toEqual({ u: 0, a: 0 });
    expect((await rpc(anna, 'game_history')).length).toBeGreaterThan(5);
  });
});
