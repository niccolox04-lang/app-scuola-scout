// Server locale: Postgres vero (PGlite), accesso, email, funzioni e tempo reale.
// Imita la parte di Supabase che usa l'app, con le STESSE migrazioni e le STESSE funzioni. Solo per sviluppo.
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { WebSocketServer } from 'ws';
import { handler as playMove } from '../supabase/functions/play-move/handler.ts';
import { handler as coach } from '../supabase/functions/coach/handler.ts';
import { handler as avvisi } from '../supabase/functions/avvisi/handler.ts';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

export const SHIM = `
do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role bypassrls; end if;
end $$;
create schema if not exists auth;
create table if not exists auth.users (id uuid primary key default gen_random_uuid(), email text unique not null, encrypted_password text,
  email_confirmed_at timestamptz, created_at timestamptz default now());
create table if not exists auth.local_tokens (token text primary key, kind text not null, user_id uuid references auth.users(id) on delete cascade, at timestamptz default now());
create table if not exists auth.local_mail (id serial primary key, email text, subject text, link text, at timestamptz default now());
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '')::uuid $$;
grant usage on schema auth, public to anon, authenticated, service_role;
create schema if not exists realtime;
create or replace function realtime.send(payload jsonb, event text, topic text, private boolean default true) returns void language sql as $$
  select pg_notify('cav_rt', jsonb_build_object('topic', topic, 'event', event, 'payload', payload)::text) $$;
create table if not exists public._migrations (name text primary key);
revoke all on public._migrations from public;`;

export async function openDb(dir) {
  const db = dir ? new PGlite(dir) : new PGlite();
  await db.exec(SHIM);
  const folder = path.join(ROOT, 'supabase/migrations');
  for (const f of fs.readdirSync(folder).sort()) {
    if ((await db.query('select 1 from public._migrations where name=$1', [f])).rows.length) continue;
    await db.exec(fs.readFileSync(path.join(folder, f), 'utf8'));
    await db.query('insert into public._migrations values ($1)', [f]);
  }
  return db;
}

/** Esegue una funzione come farebbe l'API di Supabase: con il ruolo e l'identità di chi chiama. */
export function rpcAs(db, role, sub, name, args = {}) {
  if (!/^[a-z_]+$/.test(name)) throw Object.assign(new Error('nome'), { code: '42883' });
  const keys = Object.keys(args);
  if (keys.some((k) => !/^p_[a-z_]+$/.test(k))) throw Object.assign(new Error('argomenti'), { code: '42883' });
  return db.transaction(async (tx) => {
    // i tipi degli argomenti vengono dalla firma della funzione, come fa PostgREST
    const sig = await tx.query(`select p.proargnames n, array(select format_type(t, null) from unnest(p.proargtypes) with ordinality x(t, o) order by o) t
      from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'public' and p.proname = $1`, [name]);
    if (!sig.rows.length) throw Object.assign(new Error(`funzione ${name}`), { code: '42883' });
    const types = Object.fromEntries((sig.rows[0].n ?? []).map((n, i) => [n, sig.rows[0].t[i]]));
    const bad = keys.find((k) => !types[k]);
    if (bad) throw Object.assign(new Error(`argomento ${bad}`), { code: '42883' });
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(sub ? { sub, role } : { role })]);
    await tx.exec(`set local role ${role}`);
    const lit = (v, t) => v === null || v === undefined ? 'null'
      : t === 'jsonb' ? `'${JSON.stringify(v).replace(/'/g, "''")}'::jsonb`
      : Array.isArray(v) ? `array[${v.map((x) => `'${String(x).replace(/'/g, "''")}'`).join(',')}]::${t}`
      : `'${String(v).replace(/'/g, "''")}'::${t}`;
    const r = await tx.query(`select to_jsonb(public.${name}(${keys.map((k) => `${k} => ${lit(args[k], types[k])}`).join(', ')})) r`);
    return r.rows[0]?.r ?? null;
  });
}

const b64 = (x) => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url');
const hash = (p, salt = crypto.randomBytes(16).toString('hex')) => `${salt}:${crypto.scryptSync(p, salt, 32).toString('hex')}`;
const same = (p, h) => { const [s, v] = (h ?? ':').split(':'); return crypto.timingSafeEqual(crypto.scryptSync(p, s, 32), Buffer.from(v.padEnd(64, '0'), 'hex')); };

export async function startServer({ dir = null, port = 54321, site = 'http://localhost:5180', env = {}, quiet = false } = {}) {
  const db = await openDb(dir);
  // la chiave delle sessioni resta nel database locale: riavviando non si perde l'accesso
  await db.query("insert into public._migrations select $1 where not exists (select 1 from public._migrations where name like 'segreto:%')", [`segreto:${crypto.randomBytes(32).toString('hex')}`]);
  const SECRET = (await db.query("select name from public._migrations where name like 'segreto:%'")).rows[0].name;
  const PUBLIC = 'sb_publishable_locale'; const PRIVATE = `sb_secret_${crypto.randomBytes(16).toString('hex')}`;
  const sign = (claims) => { const h = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(claims)}`; return `${h}.${crypto.createHmac('sha256', SECRET).update(h).digest('base64url')}`; };
  const verify = (t) => {
    const [h, p, s] = (t ?? '').split('.');
    if (!s || crypto.createHmac('sha256', SECRET).update(`${h}.${p}`).digest('base64url') !== s) return null;
    const c = JSON.parse(Buffer.from(p, 'base64url')); return c.exp > Date.now() / 1000 ? c : null;
  };
  const url = `http://localhost:${port}`;
  const fnEnv = (n) => ({ SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEYS: JSON.stringify({ default: PUBLIC }), SUPABASE_SECRET_KEYS: JSON.stringify({ default: PRIVATE }), ...env })[n];
  const functions = { 'play-move': playMove(fnEnv), coach: coach(fnEnv), avvisi: avvisi(fnEnv) };

  const userJson = (u) => ({ id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, email_confirmed_at: u.email_confirmed_at, confirmed_at: u.email_confirmed_at, created_at: u.created_at, app_metadata: { provider: 'email' }, user_metadata: {}, identities: [{ id: u.id, provider: 'email' }] });
  const token = async (kind, user, value = crypto.randomBytes(24).toString('hex')) => { await db.query('insert into auth.local_tokens (token, kind, user_id) values ($1,$2,$3)', [value, kind, user]); return value; };
  const session = async (u) => { const exp = Math.floor(Date.now() / 1000) + 3600; return { access_token: sign({ sub: u.id, role: 'authenticated', aud: 'authenticated', email: u.email, exp }), token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: await token('refresh', u.id), user: userJson(u) }; };
  const mail = async (u, type) => {
    const t = await token(type, u.id);
    const link = `${site}/${type === 'recovery' ? 'nuova-password' : 'conferma'}?token_hash=${t}&type=${type}`;
    await db.query('insert into auth.local_mail (email, subject, link) values ($1,$2,$3)', [u.email, type === 'recovery' ? 'Scegli una nuova password per CAV-Scacchi' : 'Conferma la tua email per CAV-Scacchi', link]);
    if (!quiet) console.log(`\n  Email per ${u.email}\n  ${link}\n`);
  };
  const byEmail = async (e) => (await db.query('select * from auth.users where email=$1', [String(e ?? '').toLowerCase().trim()])).rows[0];
  const fail = (status, error_code, msg) => ({ status, body: { code: error_code, error_code, msg } });

  async function auth(route, q, body, claims) {
    if (route === 'signup') {
      if (String(body.password ?? '').length < 8) return fail(422, 'weak_password', 'Password should be at least 8 characters');
      const old = await byEmail(body.email);
      if (old?.email_confirmed_at) return { status: 200, body: { ...userJson({ ...old, id: crypto.randomUUID() }), identities: [] } };
      if (old) { await mail(old, 'email'); return { status: 200, body: userJson(old) }; }
      try {
        const u = (await db.query('insert into auth.users (email, encrypted_password) values ($1,$2) returning *', [String(body.email).toLowerCase().trim(), hash(body.password)])).rows[0];
        await mail(u, 'email'); return { status: 200, body: userJson(u) };
      } catch { return fail(500, 'unexpected_failure', 'Database error saving new user'); }
    }
    if (route === 'token') {
      const g = q.get('grant_type');
      if (g === 'password') {
        const u = await byEmail(body.email);
        if (!u || !same(String(body.password ?? ''), u.encrypted_password)) return fail(400, 'invalid_credentials', 'Invalid login credentials');
        if (!u.email_confirmed_at) return fail(400, 'email_not_confirmed', 'Email not confirmed');
        return { status: 200, body: await session(u) };
      }
      if (g === 'refresh_token') {
        const t = (await db.query(`delete from auth.local_tokens where token=$1 and kind='refresh' returning user_id`, [body.refresh_token])).rows[0];
        const u = t && (await db.query('select * from auth.users where id=$1', [t.user_id])).rows[0];
        return u ? { status: 200, body: await session(u) } : fail(400, 'refresh_token_not_found', 'Invalid Refresh Token');
      }
    }
    if (route === 'verify') {
      const kind = body.type === 'signup' ? 'email' : body.type;
      const t = (await db.query(`delete from auth.local_tokens where token=$1 and kind=$2 and at > now() - interval '1 day' returning user_id`, [body.token_hash, kind])).rows[0];
      if (!t || !['email', 'recovery'].includes(kind)) return fail(403, 'otp_expired', 'Email link is invalid or has expired');
      const u = (await db.query('update auth.users set email_confirmed_at=coalesce(email_confirmed_at, now()) where id=$1 returning *', [t.user_id])).rows[0];
      return { status: 200, body: await session(u) };
    }
    if (route === 'recover') { const u = await byEmail(body.email); if (u) await mail(u, 'recovery'); return { status: 200, body: {} }; }
    if (route === 'resend') { const u = await byEmail(body.email); if (u && !u.email_confirmed_at) await mail(u, 'email'); return { status: 200, body: {} }; }
    if (route === 'settings') return { status: 200, body: { mailer_autoconfirm: false, disable_signup: false } };
    if (!claims) return fail(401, 'no_authorization', 'This endpoint requires a valid Bearer token');
    const u = (await db.query('select * from auth.users where id=$1', [claims.sub])).rows[0];
    if (!u) return fail(403, 'user_not_found', 'User not found');
    if (route === 'user') { if (body?.password) await db.query('update auth.users set encrypted_password=$1 where id=$2', [hash(body.password), u.id]); return { status: 200, body: userJson(u) }; }
    if (route === 'logout') { await db.query(`delete from auth.local_tokens where user_id=$1 and kind='refresh'`, [u.id]); return { status: 204, body: null }; }
    return fail(404, 'not_found', 'not found');
  }

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*', 'Access-Control-Expose-Headers': '*' };
  const server = http.createServer(async (req, res) => {
    const send = (status, body, h = {}) => { res.writeHead(status, { ...CORS, 'Content-Type': 'application/json', ...h }); res.end(body === null ? undefined : typeof body === 'string' ? body : JSON.stringify(body)); };
    try {
      const u = new URL(req.url, url);
      if (req.method === 'OPTIONS') return send(200, 'ok');
      let raw = ''; for await (const c of req) raw += c;
      const bearer = (req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
      if (u.pathname === '/posta') {
        const l = (await db.query('select * from auth.local_mail order by id desc limit 50')).rows;
        return send(200, `<!doctype html><html lang="it"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta http-equiv="refresh" content="4"><title>Posta locale</title><body style="font:16px system-ui;max-width:640px;margin:40px auto;padding:0 16px;color:#211c4a"><h1>Posta locale</h1><p>Qui arrivano le email dell'app quando gira sul tuo computer. Online le spedisce Brevo.</p>${l.map((m) => `<div style="border:1px solid #d9d5f3;border-radius:14px;padding:16px;margin:12px 0"><b>${esc(m.subject)}</b><br>${esc(m.email)}<p><a href="${esc(m.link)}">Apri il link</a></p></div>`).join('') || '<p>Nessuna email.</p>'}`, { 'Content-Type': 'text/html; charset=utf-8' });
      }
      if (u.pathname.startsWith('/functions/v1/')) {
        const f = functions[u.pathname.slice(14)];
        if (!f) return send(404, { error: 'funzione' });
        const r = await f(new Request(u, { method: req.method, headers: req.headers, body: raw || undefined }));
        return send(r.status, await r.text());
      }
      const key = req.headers.apikey ?? u.searchParams.get('apikey');
      if (key !== PUBLIC && key !== PRIVATE) return send(401, { message: 'Invalid API key' });
      const claims = verify(bearer);
      if (u.pathname.startsWith('/auth/v1/')) { const r = await auth(u.pathname.slice(9), u.searchParams, raw ? JSON.parse(raw) : {}, claims); return send(r.status, r.body); }
      if (u.pathname.startsWith('/rest/v1/rpc/')) {
        if (bearer && bearer !== PUBLIC && !claims) return send(401, { code: 'PGRST301', message: 'JWT expired' });
        const role = key === PRIVATE ? 'service_role' : claims ? 'authenticated' : 'anon';
        try { return send(200, JSON.stringify(await rpcAs(db, role, claims?.sub, u.pathname.slice(13), raw ? JSON.parse(raw) : {}))); }
        catch (e) { if (!quiet && e.code !== 'P0001') console.error('SQL', u.pathname, e.code, e.message); return send(e.code === '42501' ? 403 : e.code === '42883' ? 404 : 400, { code: e.code, message: e.message }); }
      }
      send(404, { message: 'not found' });
    } catch (e) { console.error(e); send(500, { message: 'errore' }); }
  });

  // tempo reale: protocollo Phoenix, solo messaggi dal database al canale privato dell'utente
  const wss = new WebSocketServer({ noServer: true }); const socks = new Set();
  server.on('upgrade', (req, s, head) => { if (!req.url.startsWith('/realtime/v1/websocket')) return s.destroy(); wss.handleUpgrade(req, s, head, (ws) => wss.emit('connection', ws, req)); });
  wss.on('connection', (ws, req) => {
    const v2 = /vsn=2/.test(req.url); const topics = new Map(); const c = { ws, v2, topics }; socks.add(c); ws.on('close', () => socks.delete(c));
    ws.on('message', (d, bin) => {
      if (bin) return; const m = JSON.parse(d); const [join, ref, topic, event, payload] = Array.isArray(m) ? m : [m.join_ref, m.ref, m.topic, m.event, m.payload];
      let status = 'ok';
      if (event === 'phx_join') { const cl = verify(payload?.access_token); if (topic === `realtime:user:${cl?.sub}`) topics.set(topic, join ?? ref); else status = 'error'; }
      if (event === 'phx_leave') topics.delete(topic);
      if (event === 'access_token') return;
      const p = { status, response: status === 'ok' ? { postgres_changes: [] } : { reason: 'Unauthorized' } };
      ws.send(JSON.stringify(v2 ? [join, ref, topic, 'phx_reply', p] : { topic, event: 'phx_reply', payload: p, ref, join_ref: join }));
    });
  });
  await db.listen('cav_rt', (s) => { const m = JSON.parse(s); const topic = `realtime:${m.topic}`; const p = { type: 'broadcast', event: m.event, payload: m.payload };
    for (const c of socks) if (c.topics.has(topic)) c.ws.send(JSON.stringify(c.v2 ? [c.topics.get(topic), null, topic, 'broadcast', p] : { topic, event: 'broadcast', payload: p, ref: null })); });
  const timer = setInterval(() => db.query('select chess.sweep()').catch(() => {}), 60_000);
  await new Promise((ok, no) => server.listen(port, ok).once('error', no));
  return { db, url, key: PUBLIC, fnEnv, close: async () => { clearInterval(timer); for (const c of socks) c.ws.terminate(); server.closeAllConnections(); await new Promise((r) => server.close(r)); await db.close(); } };
}
