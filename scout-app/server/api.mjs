import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { promisify } from 'node:util'
import { ASSOCS, assocOf } from '../src/data/sections.ts'

/** Account, gruppi, calendario e avvisi condivisi. Ogni permesso si decide qui: le schermate nascondono soltanto. */
const SCHEMA = `
create table if not exists users(id text primary key, email text not null unique collate nocase, name text not null, pass text not null, recovery text not null, prefs text not null default '{}', at integer not null);
create table if not exists sessions(token text primary key, user text not null references users(id) on delete cascade, until integer not null);
create table if not exists groups(id text primary key, name text not null, city text not null, assoc text not null, at integer not null);
create table if not exists codes(grp text not null references groups(id) on delete cascade, section text not null, code text not null unique, primary key(grp, section));
create table if not exists members(id text primary key, grp text not null references groups(id) on delete cascade, user text not null references users(id) on delete cascade, section text not null, role text not null, child text not null default '', status text not null, at integer not null, unique(grp, user, section));
create table if not exists events(id text primary key, grp text not null references groups(id) on delete cascade, section text not null, date text not null, end text, time text, title text not null, kind text not null, place text, note text, by text references users(id) on delete set null, at integer not null);
create table if not exists rsvp(event text not null references events(id) on delete cascade, user text not null references users(id) on delete cascade, answer text not null, note text not null default '', primary key(event, user));
create table if not exists items(id text primary key, event text not null references events(id) on delete cascade, text text not null, user text references users(id) on delete set null);
create table if not exists rides(id text primary key, event text not null references events(id) on delete cascade, user text not null references users(id) on delete cascade, way text not null, place text not null, seats integer not null, at integer not null, unique(event, user));
create table if not exists riders(ride text not null references rides(id) on delete cascade, user text not null references users(id) on delete cascade, primary key(ride, user));
create table if not exists notices(id text primary key, grp text not null references groups(id) on delete cascade, section text not null, title text not null, body text not null, by text references users(id) on delete set null, at integer not null);
create table if not exists reads(notice text not null references notices(id) on delete cascade, user text not null references users(id) on delete cascade, primary key(notice, user));
create table if not exists boards(id text primary key, grp text not null references groups(id) on delete cascade, section text not null, kind text not null, at integer not null);
create table if not exists cells(board text not null references boards(id) on delete cascade, key text not null, val text not null, primary key(board, key));
create index if not exists boards_grp on boards(grp, at);
create index if not exists events_grp on events(grp, date);
create index if not exists members_user on members(user);
create index if not exists notices_grp on notices(grp, at);
`
const KINDS = ['riunione', 'uscita', 'campo', 'coca', 'messa', 'servizio', 'fondi', 'altro']
const WAYS = ['tutto', 'andata', 'ritorno']
const ROLES = ['admin', 'capo', 'membro', 'genitore']
const DAY = 86400000, STAY = 60 * DAY
const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

class Fail extends Error { constructor(status, code) { super(code); this.status = status; this.code = code } }
const fail = (status, code) => { throw new Fail(status, code) }
const id = () => randomBytes(9).toString('base64url')
const sha = s => createHash('sha256').update(s).digest('hex')
const code = n => Array.from({ length: n }, () => ABC[randomInt(ABC.length)]).join('')
const clean = s => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
const kdf = promisify(scrypt)
const hash = async p => { const salt = randomBytes(16); return salt.toString('hex') + ':' + (await kdf(p, salt, 32, { N: 32768, maxmem: 64e6 })).toString('hex') }
const check = async (p, stored) => { const [salt, key] = stored.split(':'); return timingSafeEqual(await kdf(p, Buffer.from(salt, 'hex'), 32, { N: 32768, maxmem: 64e6 }), Buffer.from(key, 'hex')) }
const text = (v, max, need = true) => { const s = typeof v === 'string' ? v.trim() : ''; if (need && !s) fail(400, 'missing'); if (s.length > max) fail(400, 'long'); return s }
const isDate = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && new Date(d + 'T12:00Z').toISOString().slice(0, 10) === d
const date = v => { try { if (isDate(v)) return v } catch { /* data impossibile */ } return fail(400, 'date') }
const plus = (d, n) => new Date(Date.parse(d + 'T12:00Z') + n * DAY).toISOString().slice(0, 10)
const password = v => { if (typeof v !== 'string' || v.length < 10) fail(400, 'weak'); if (v.length > 200) fail(400, 'long'); return v }

/* Lavori condivisi: ogni lavoro è fatto di caselle, così due persone che cambiano cose diverse non si cancellano a vicenda.
   Una regola che finisce con il punto vale per tutte le chiavi che cominciano così; il primo campo di un oggetto è obbligatorio. */
const str = max => v => { if (typeof v !== 'string') fail(400, 'missing'); if (v.length > max) fail(400, 'long'); return v }
const int = (lo, hi) => v => Number.isInteger(v) && v >= lo && v <= hi ? v : fail(400, 'missing')
const flag = v => typeof v === 'boolean' ? v : fail(400, 'missing')
const maybe = v => v === '' ? '' : date(v)
const BOARDS = {
  campo: { name: str(60), start: maybe, days: int(1, 30), place: str(100), 'done.': flag, 'who.': str(24), 'plan.': str(300), 'extra.': { text: str(120), by: maybe } },
  magazzino: { 'kit.': { name: str(60), qty: int(1, 9999), state: v => ['ok', 'fix', 'gone'].includes(v) ? v : fail(400, 'missing'), who: str(30), since: maybe } },
  impresa: { title: str(80), why: str(400), due: maybe, phase: int(0, 4), good: str(600), change: str(600), 'task.': { text: str(120), who: str(30), by: maybe, done: flag } },
}
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v)
const CELLS = 800

export function createApi(file, { limits = true } = {}) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true })
  const db = new DatabaseSync(file)
  db.exec('pragma journal_mode = wal; pragma foreign_keys = on;' + SCHEMA)
  db.prepare('delete from sessions where until < ?').run(Date.now())
  const kept = new Map(), q = sql => { let s = kept.get(sql); if (!s) kept.set(sql, s = db.prepare(sql)); return s }
  const one = (sql, ...a) => q(sql).get(...a), all = (sql, ...a) => q(sql).all(...a), run = (sql, ...a) => q(sql).run(...a)
  const tx = f => { db.exec('begin immediate'); try { const r = f(); db.exec('commit'); return r } catch (e) { db.exec('rollback'); throw e } }
  const dummy = hash(id())

  /* Tentativi: pochi per volta, così codici e password non si indovinano. */
  const tries = new Map()
  const limit = (key, max, ms) => {
    if (!limits) return
    const now = Date.now(), t = tries.get(key)
    if (tries.size > 5000) for (const [k, v] of tries) if (v.until < now) tries.delete(k)
    if (!t || t.until < now) tries.set(key, { n: 1, until: now + ms }); else if (++t.n > max) fail(429, 'slow')
  }

  const live = new Map()
  const ping = g => live.get(g)?.forEach(r => r.write('data: x\n\n'))

  /* Permessi */
  const leaders = assoc => assocOf(assoc).sections.find(s => s.stage === 'leader')?.id
  const access = (g, user) => {
    const group = one('select id, name, city, assoc from groups where id = ?', g), rows = group ? all("select * from members where grp = ? and user = ? and status = 'ok'", g, user.id) : []
    if (!rows.length) fail(403, 'nogroup')
    const admin = rows.some(r => r.role === 'admin'), sections = assocOf(group.assoc).sections.map(s => s.id), chief = rows.filter(r => r.role === 'capo').map(r => r.section)
    const lead = admin ? [...sections, '*'] : [...new Set([...chief, ...(chief.length ? [leaders(group.assoc)] : [])])]
    const see = admin ? [...sections, '*'] : [...new Set([...rows.map(r => r.section), ...lead, '*'])]
    return { group, rows, admin, lead, see, chief, sections }
  }
  const mustLead = (a, section) => { if (![...a.sections, '*'].includes(section)) fail(400, 'section'); if (!a.lead.includes(section)) fail(403, 'role'); return section }
  // Un passaggio lo offre solo un adulto già approvato dal gruppo.
  const adult = a => a.rows.some(r => r.role !== 'membro')
  const rideOf = (rid, user) => { const r = one('select * from rides where id = ?', rid) ?? fail(404, 'gone'); return { r, ...eventOf(r.event, user) } }
  const eventOf = (eid, user) => { const e = one('select * from events where id = ?', eid); if (!e) fail(404, 'gone'); const a = access(e.grp, user); if (!a.see.includes(e.section)) fail(404, 'gone'); return { e, a } }
  // Campo e magazzino sono dei capi; un'impresa la vede tutta la branca.
  const canSee = (a, o) => (o.kind === 'impresa' ? a.see : a.lead).includes(o.section)
  const boardOf = (bid, user) => { const o = one('select * from boards where id = ?', bid) ?? fail(404, 'gone'), a = access(o.grp, user); if (!canSee(a, o)) fail(404, 'gone'); return { o, a } }
  const setCell = (bid, key, v) => run('insert into cells values(?,?,?) on conflict(board, key) do update set val = excluded.val', bid, key, JSON.stringify(v))
  const write = (o, cells) => {
    if (!isObj(cells) || Object.keys(cells).length > 400) fail(400, 'long')
    for (const [key, val] of Object.entries(cells)) {
      const name = key.includes('.') ? key.slice(0, key.indexOf('.') + 1) : key, rule = /^[\w.-]{1,40}$/.test(key) && !key.endsWith('.') && Object.hasOwn(BOARDS[o.kind], name) ? BOARDS[o.kind][name] : fail(400, 'missing')
      if (val === null) { if (key !== 'title') run('delete from cells where board = ? and key = ?', o.id, key); continue }
      if (typeof rule === 'function') { const v = rule(val); if (key === 'title' && !v.trim()) continue; setCell(o.id, key, v); continue }
      if (!isObj(val)) fail(400, 'missing')
      const row = one('select val from cells where board = ? and key = ?', o.id, key), old = row && JSON.parse(row.val), first = Object.keys(rule)[0]
      // Una modifica a qualcosa che intanto è stato tolto non lo fa rinascere a metà.
      if (!old && !(first in val)) continue
      const v = { ...old }; for (const k of Object.keys(rule)) if (k in val) v[k] = rule[k](val[k])
      if (!v[first].trim()) fail(400, 'missing')
      if ('who' in val && val.who !== old?.who) delete v.own
      setCell(o.id, key, v)
    }
    if (one('select count(*) n from cells where board = ?', o.id).n > CELLS) fail(400, 'toomany')
  }
  // Chi esce dal gruppo lascia liberi i compiti che si era preso.
  const release = (g, uid) => all("select c.* from cells c join boards b on b.id = c.board where b.grp = ? and b.kind = 'impresa' and c.key like 'task.%'", g).forEach(c => { const { own, ...v } = JSON.parse(c.val); if (own === uid) setCell(c.board, c.key, { ...v, who: '' }) })
  const soleAdmin = (g, uid) => one("select count(*) n from members where grp = ? and role = 'admin' and status = 'ok' and user <> ?", g, uid).n === 0
  const othersIn = (g, uid) => one('select count(*) n from members where grp = ? and user <> ?', g, uid).n > 0
  const freshCode = (g, section) => { for (;;) { const c = code(8); if (one('select 1 from codes where code = ?', c)) continue; run('insert into codes values(?,?,?) on conflict(grp, section) do update set code = excluded.code', g, section, c); return c } }

  const me = u => ({
    user: { id: u.id, email: u.email, name: u.name, prefs: JSON.parse(u.prefs) },
    memberships: all('select m.id, m.grp "group", g.name, g.city, g.assoc, m.section, m.role, m.status, m.child from members m join groups g on g.id = m.grp where m.user = ? order by m.at', u.id),
  })
  const session = (res, u, secure) => {
    const token = randomBytes(32).toString('base64url')
    run('insert into sessions values(?,?,?)', sha(token), u.id, Date.now() + STAY)
    res.setHeader('set-cookie', `passo=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${STAY / 1000}${secure ? '; Secure' : ''}`)
  }
  const who = u => u?.name ?? ''

  function view(g, user) {
    const { group, rows, admin, lead, see, chief } = access(g, user), from = plus(new Date().toISOString().slice(0, 10), -200)
    const people = all("select m.id, m.user, m.section, m.role, m.child, m.status, m.at, u.name from members m join users u on u.id = m.user where m.grp = ? order by u.name collate nocase", g), ok = people.filter(p => p.status === 'ok')
    const label = p => p.child || p.name
    const events = all('select e.*, u.name author from events e left join users u on u.id = e.by where e.grp = ? and coalesce(e.end, e.date) >= ? order by e.date, coalesce(e.time, \'\')', g, from).filter(e => see.includes(e.section)).map(e => {
      const answers = all('select r.user, r.answer, r.note, u.name from rsvp r join users u on u.id = r.user where r.event = ?', e.id), mine = answers.find(r => r.user === user.id), can = lead.includes(e.section)
      const wanted = [...new Map(ok.filter(p => e.section === '*' || p.section === e.section || (e.section === leaders(group.assoc) && p.role === 'capo')).map(p => [p.user, p])).values()]
      const nameOf = r => { const p = wanted.find(x => x.user === r.user) ?? ok.find(x => x.user === r.user); return p ? label(p) : r.name }
      return {
        id: e.id, section: e.section, date: e.date, end: e.end ?? undefined, time: e.time ?? undefined, title: e.title, kind: e.kind, place: e.place ?? undefined, note: e.note ?? undefined, author: e.author ?? '',
        count: { si: answers.filter(r => r.answer === 'si').length, no: answers.filter(r => r.answer === 'no').length, wait: wanted.filter(p => !answers.some(r => r.user === p.user)).length },
        mine: mine ? { answer: mine.answer, note: mine.note } : null, can,
        items: all('select i.id, i.text, i.user, u.name from items i left join users u on u.id = i.user where i.event = ? order by i.rowid', e.id).map(i => ({ id: i.id, text: i.text, taken: i.user ? who(i) : '', mine: i.user === user.id })),
        // Chi viaggia con chi lo leggono l'autista e i capi; gli altri vedono solo i posti.
        rides: all('select r.*, u.name from rides r join users u on u.id = r.user where r.event = ? order by r.at', e.id).map(r => { const on = all('select x.user, u.name from riders x join users u on u.id = x.user where x.ride = ?', r.id), mine = r.user === user.id; return { id: r.id, driver: r.name, way: r.way, place: r.place, seats: r.seats, used: on.length, mine, in: on.some(x => x.user === user.id), can, ...(mine || can ? { riders: on.map(nameOf) } : {}) } }),
        ...(can ? { answers: answers.map(r => ({ name: nameOf(r), answer: r.answer, note: r.note })), missing: wanted.filter(p => !answers.some(r => r.user === p.user)).map(label) } : {}),
      }
    })
    const notices = all('select n.*, u.name author from notices n left join users u on u.id = n.by where n.grp = ? order by n.at desc limit 200', g).filter(n => see.includes(n.section)).slice(0, 60).map(n => ({
      id: n.id, section: n.section, title: n.title, body: n.body, at: n.at, author: n.author ?? '', can: lead.includes(n.section),
      read: !!one('select 1 from reads where notice = ? and user = ?', n.id, user.id), ...(lead.includes(n.section) ? { reads: one('select count(*) n from reads where notice = ?', n.id).n } : {}),
    }))
    const boards = all('select * from boards where grp = ? order by at desc, rowid desc', g).filter(o => canSee({ see, lead }, o)).map(o => ({
      id: o.id, kind: o.kind, section: o.section, can: lead.includes(o.section), join: rows.some(r => r.role === 'membro' && ['*', r.section].includes(o.section)),
      cells: Object.fromEntries(all('select key, val from cells where board = ? order by rowid', o.id).map(c => { const v = JSON.parse(c.val); if (!isObj(v)) return [c.key, v]; const { own, ...x } = v; return [c.key, own === user.id ? { ...x, mine: true } : x] })),
    }))
    const manage = admin ? assocOf(group.assoc).sections.map(s => s.id) : chief
    return {
      group, me: rows.map(r => ({ id: r.id, section: r.section, role: r.role })), admin, lead, manage, see, events, notices, boards,
      ...(manage.length ? { people: people.filter(p => manage.includes(p.section)).map(({ user: u, ...p }) => ({ ...p, self: u === user.id })), codes: Object.fromEntries(all('select section, code from codes where grp = ?', g).filter(c => manage.includes(c.section)).map(c => [c.section, c.code.slice(0, 4) + '-' + c.code.slice(4)])) } : {}),
    }
  }

  const eventBody = (b, a) => {
    const d = date(b.date), end = b.end ? date(b.end) : null
    if (end && end < d) fail(400, 'date')
    if (b.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(b.time)) fail(400, 'date')
    return { section: mustLead(a, b.section), date: d, end: end && end > d ? end : null, time: b.time || null, title: text(b.title, 120), kind: KINDS.includes(b.kind) ? b.kind : 'altro', place: text(b.place, 160, false) || null, note: text(b.note, 1000, false) || null }
  }

  /* [metodo, percorso, serve l'accesso, azione] */
  const routes = [
    ['POST', /^\/auth\/register$/, false, async ({ b, ip, res, secure }) => {
      limit('reg:' + ip, 12, 3600000)
      const email = text(b.email, 200).toLowerCase(), name = text(b.name, 40)
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) fail(400, 'email')
      password(b.password); if (b.age !== true) fail(400, 'age')
      if (one('select 1 from users where email = ?', email)) fail(409, 'taken')
      const rec = code(16), u = { id: id(), email, name, prefs: '{}' }, pass = await hash(b.password), recovery = await hash(rec)
      try { run('insert into users(id, email, name, pass, recovery, at) values(?,?,?,?,?,?)', u.id, email, name, pass, recovery, Date.now()) } catch { fail(409, 'taken') }
      session(res, u, secure)
      return { ...me(u), recovery: rec.match(/.{4}/g).join('-') }
    }],
    ['POST', /^\/auth\/login$/, false, async ({ b, ip, res, secure }) => {
      const email = text(b.email, 200).toLowerCase(); limit(`in:${ip}:${email}`, 8, 900000); limit('in:' + ip, 60, 900000)
      const u = one('select * from users where email = ?', email), good = await check(String(b.password ?? '').slice(0, 200), u?.pass ?? await dummy)
      if (!u || !good) fail(401, 'wrong')
      tries.delete(`in:${ip}:${email}`); session(res, u, secure)
      return me(u)
    }],
    ['POST', /^\/auth\/reset$/, false, async ({ b, ip, res, secure }) => {
      const email = text(b.email, 200).toLowerCase(); limit(`re:${ip}:${email}`, 6, 3600000); limit('re:' + ip, 30, 3600000)
      const u = one('select * from users where email = ?', email), good = await check(clean(b.code), u?.recovery ?? await dummy)
      if (!u || !good) fail(401, 'badcode')
      const rec = code(16), pass = await hash(password(b.password)), recovery = await hash(rec)
      tx(() => { run('update users set pass = ?, recovery = ? where id = ?', pass, recovery, u.id); run('delete from sessions where user = ?', u.id) })
      session(res, u, secure)
      return { ...me(u), recovery: rec.match(/.{4}/g).join('-') }
    }],
    ['POST', /^\/auth\/logout$/, false, ({ token, res }) => { if (token) run('delete from sessions where token = ?', sha(token)); res.setHeader('set-cookie', 'passo=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0'); return {} }],
    ['GET', /^\/me$/, false, ({ user }) => user ? me(user) : { user: null, memberships: [] }],
    ['PATCH', /^\/me$/, true, async ({ b, user, token }) => {
      if (b.name !== undefined) run('update users set name = ? where id = ?', text(b.name, 40), user.id)
      if (b.prefs !== undefined) { const p = JSON.stringify(b.prefs); if (!b.prefs || typeof b.prefs !== 'object' || Array.isArray(b.prefs) || p.length > 4000) fail(400, 'long'); run('update users set prefs = ? where id = ?', p, user.id) }
      if (b.password !== undefined) {
        limit('pw:' + user.id, 8, 900000)
        if (!await check(String(b.old ?? '').slice(0, 200), user.pass)) fail(401, 'wrong')
        run('update users set pass = ? where id = ?', await hash(password(b.password)), user.id); run('delete from sessions where user = ? and token <> ?', user.id, sha(token))
      }
      return me(one('select * from users where id = ?', user.id))
    }],
    ['DELETE', /^\/me$/, true, async ({ b, user, res }) => {
      limit('pw:' + user.id, 8, 900000)
      if (!await check(String(b.password ?? '').slice(0, 200), user.pass)) fail(401, 'wrong')
      const mine = all("select distinct grp from members where user = ? and role = 'admin' and status = 'ok'", user.id).map(x => x.grp).filter(g => soleAdmin(g, user.id))
      if (mine.some(g => othersIn(g, user.id))) fail(409, 'lastadmin')
      const touched = all('select distinct grp from members where user = ?', user.id).map(x => x.grp)
      tx(() => { touched.forEach(g => release(g, user.id)); mine.forEach(g => run('delete from groups where id = ?', g)); run('delete from users where id = ?', user.id) })
      touched.forEach(ping); res.setHeader('set-cookie', 'passo=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0')
      return {}
    }],
    ['POST', /^\/groups$/, true, ({ b, user }) => {
      limit('grp:' + user.id, 10, DAY)
      const name = text(b.name, 60), city = text(b.city, 60), assoc = ASSOCS.find(a => a.id === b.assoc) ?? fail(400, 'section'), section = assoc.sections.find(s => s.id === b.section) ?? fail(400, 'section'), g = id()
      tx(() => {
        run('insert into groups values(?,?,?,?,?)', g, name, city, assoc.id, Date.now()); assoc.sections.forEach(s => freshCode(g, s.id))
        run('insert into members values(?,?,?,?,?,?,?,?)', id(), g, user.id, section.id, 'admin', '', 'ok', Date.now())
      })
      return { group: g, ...me(user) }
    }],
    ['GET', /^\/invite\/([^/]+)$/, false, ({ p, ip }) => {
      limit('inv:' + ip, 30, 600000)
      return one('select g.name, g.city, g.assoc, c.section from codes c join groups g on g.id = c.grp where c.code = ?', clean(p[0])) ?? fail(404, 'nocode')
    }],
    ['POST', /^\/join$/, true, ({ b, user }) => {
      limit('join:' + user.id, 20, 3600000)
      const c = one('select * from codes where code = ?', clean(b.code)) ?? fail(404, 'nocode'), role = ['membro', 'genitore', 'capo'].includes(b.role) ? b.role : fail(400, 'role'), child = role === 'genitore' ? text(b.child, 40) : ''
      if (one('select 1 from members where grp = ? and user = ? and section = ?', c.grp, user.id, c.section)) fail(409, 'already')
      run('insert into members values(?,?,?,?,?,?,?,?)', id(), c.grp, user.id, c.section, role, child, 'wait', Date.now()); ping(c.grp)
      return { group: c.grp, ...me(user) }
    }],
    ['GET', /^\/groups\/([^/]+)$/, true, ({ p, user }) => view(p[0], user)],
    ['PATCH', /^\/groups\/([^/]+)$/, true, ({ p, b, user }) => { if (!access(p[0], user).admin) fail(403, 'role'); run('update groups set name = ?, city = ? where id = ?', text(b.name, 60), text(b.city, 60), p[0]); ping(p[0]); return view(p[0], user) }],
    ['DELETE', /^\/groups\/([^/]+)$/, true, ({ p, b, user }) => { const a = access(p[0], user); if (!a.admin) fail(403, 'role'); if (text(b.name, 60) !== a.group.name) fail(400, 'name'); run('delete from groups where id = ?', p[0]); ping(p[0]); return me(user) }],
    ['POST', /^\/groups\/([^/]+)\/codes$/, true, ({ p, b, user }) => { const a = access(p[0], user); if (!a.sections.includes(b.section)) fail(400, 'section'); if (!a.admin && !a.chief.includes(b.section)) fail(403, 'role'); freshCode(p[0], b.section); ping(p[0]); return view(p[0], user) }],
    ['PATCH', /^\/members\/([^/]+)$/, true, ({ p, b, user }) => {
      const m = one('select * from members where id = ?', p[0]) ?? fail(404, 'gone'), a = access(m.grp, user)
      if (!a.admin && !a.chief.includes(m.section)) fail(403, 'role')
      const role = b.role ?? m.role, section = b.section ?? m.section
      if (!ROLES.includes(role) || !a.sections.includes(section)) fail(400, 'section')
      // Capi e amministratori li nomina solo un amministratore; un capo gestisce i ragazzi e i genitori della sua branca.
      if (!a.admin && (['admin', 'capo'].includes(role) || ['admin', 'capo'].includes(m.role) || section !== m.section)) fail(403, 'adminonly')
      if (m.role === 'admin' && role !== 'admin' && m.status === 'ok' && soleAdmin(m.grp, m.user) && !one("select 1 from members where grp = ? and user = ? and role = 'admin' and id <> ?", m.grp, m.user, m.id)) fail(409, 'lastadmin')
      try { run("update members set role = ?, section = ?, status = 'ok' where id = ?", role, section, m.id) } catch { fail(409, 'already') }
      ping(m.grp); return view(m.grp, user)
    }],
    ['DELETE', /^\/members\/([^/]+)$/, true, ({ p, user }) => {
      const m = one('select * from members where id = ?', p[0]) ?? fail(404, 'gone'), self = m.user === user.id
      if (!self) { const a = access(m.grp, user); if (!a.admin && (!a.chief.includes(m.section) || ['admin', 'capo'].includes(m.role) && m.status === 'ok')) fail(403, 'adminonly') }
      if (m.role === 'admin' && m.status === 'ok' && soleAdmin(m.grp, m.user) && !one("select 1 from members where grp = ? and user = ? and role = 'admin' and id <> ?", m.grp, m.user, m.id)) fail(409, 'lastadmin')
      tx(() => {
        run('delete from members where id = ?', m.id)
        // Chi esce non lascia tracce sugli appuntamenti futuri.
        if (!one('select 1 from members where grp = ? and user = ?', m.grp, m.user)) { run('delete from rsvp where user = ? and event in (select id from events where grp = ?)', m.user, m.grp); run('update items set user = null where user = ? and event in (select id from events where grp = ?)', m.user, m.grp); run('delete from rides where user = ? and event in (select id from events where grp = ?)', m.user, m.grp); run('delete from riders where user = ? and ride in (select r.id from rides r join events e on e.id = r.event where e.grp = ?)', m.user, m.grp); release(m.grp, m.user) }
      })
      ping(m.grp); return self ? me(user) : view(m.grp, user)
    }],
    ['POST', /^\/groups\/([^/]+)\/events$/, true, ({ p, b, user }) => {
      const a = access(p[0], user), e = eventBody(b, a), weeks = Math.min(45, Math.max(1, Math.trunc(Number(b.weeks)) || 1)), items = (Array.isArray(b.items) ? b.items : []).slice(0, 40).map(x => text(x, 80, false)).filter(Boolean)
      tx(() => { for (let i = 0; i < weeks; i++) { const eid = id(); run('insert into events values(?,?,?,?,?,?,?,?,?,?,?,?)', eid, p[0], e.section, plus(e.date, 7 * i), e.end && plus(e.end, 7 * i), e.time, e.title, e.kind, e.place, e.note, user.id, Date.now()); items.forEach(x => run('insert into items values(?,?,?,null)', id(), eid, x)) } })
      ping(p[0]); return view(p[0], user)
    }],
    ['PATCH', /^\/events\/([^/]+)$/, true, ({ p, b, user }) => { const { e, a } = eventOf(p[0], user); mustLead(a, e.section); const n = eventBody(b, a); run('update events set section=?, date=?, end=?, time=?, title=?, kind=?, place=?, note=? where id=?', n.section, n.date, n.end, n.time, n.title, n.kind, n.place, n.note, e.id); ping(e.grp); return view(e.grp, user) }],
    ['DELETE', /^\/events\/([^/]+)$/, true, ({ p, user }) => { const { e, a } = eventOf(p[0], user); mustLead(a, e.section); run('delete from events where id = ?', e.id); ping(e.grp); return view(e.grp, user) }],
    ['PUT', /^\/events\/([^/]+)\/rsvp$/, true, ({ p, b, user }) => {
      const { e } = eventOf(p[0], user)
      if (b.answer === null) run('delete from rsvp where event = ? and user = ?', e.id, user.id)
      else run('insert into rsvp values(?,?,?,?) on conflict(event, user) do update set answer = excluded.answer, note = excluded.note', e.id, user.id, ['si', 'no'].includes(b.answer) ? b.answer : fail(400, 'missing'), text(b.note, 200, false))
      ping(e.grp); return view(e.grp, user)
    }],
    ['POST', /^\/events\/([^/]+)\/items$/, true, ({ p, b, user }) => { const { e, a } = eventOf(p[0], user); mustLead(a, e.section); if (one('select count(*) n from items where event = ?', e.id).n >= 40) fail(400, 'long'); run('insert into items values(?,?,?,null)', id(), e.id, text(b.text, 80)); ping(e.grp); return view(e.grp, user) }],
    ['PUT', /^\/items\/([^/]+)$/, true, ({ p, b, user }) => {
      const i = one('select * from items where id = ?', p[0]) ?? fail(404, 'gone'), { e } = eventOf(i.event, user)
      if (i.user && i.user !== user.id) fail(409, 'claimed')
      run('update items set user = ? where id = ?', b.on ? user.id : null, i.id); ping(e.grp); return view(e.grp, user)
    }],
    ['DELETE', /^\/items\/([^/]+)$/, true, ({ p, user }) => { const i = one('select * from items where id = ?', p[0]) ?? fail(404, 'gone'), { e, a } = eventOf(i.event, user); mustLead(a, e.section); run('delete from items where id = ?', i.id); ping(e.grp); return view(e.grp, user) }],
    ['POST', /^\/events\/([^/]+)\/rides$/, true, ({ p, b, user }) => {
      const { e, a } = eventOf(p[0], user), seats = Math.trunc(Number(b.seats)); if (!adult(a)) fail(403, 'adults'); if (!(seats >= 1 && seats <= 8)) fail(400, 'missing')
      if (one('select 1 from rides where event = ? and user = ?', e.id, user.id)) fail(409, 'oneride')
      tx(() => { run('delete from riders where user = ? and ride in (select id from rides where event = ?)', user.id, e.id); run('insert into rides values(?,?,?,?,?,?,?)', id(), e.id, user.id, WAYS.includes(b.way) ? b.way : 'tutto', text(b.place, 80), seats, Date.now()) })
      ping(e.grp); return view(e.grp, user)
    }],
    ['PUT', /^\/rides\/([^/]+)$/, true, ({ p, b, user }) => {
      const { r, e } = rideOf(p[0], user)
      tx(() => {
        if (!b.on) return run('delete from riders where ride = ? and user = ?', r.id, user.id)
        if (r.user === user.id) fail(400, 'missing')
        if (one('select 1 from riders where ride = ? and user = ?', r.id, user.id)) return
        if (one('select count(*) n from riders where ride = ?', r.id).n >= r.seats) fail(409, 'full')
        run('insert into riders values(?,?)', r.id, user.id)
      })
      ping(e.grp); return view(e.grp, user)
    }],
    ['DELETE', /^\/rides\/([^/]+)$/, true, ({ p, user }) => { const { r, e, a } = rideOf(p[0], user); if (r.user !== user.id) mustLead(a, e.section); run('delete from rides where id = ?', r.id); ping(e.grp); return view(e.grp, user) }],
    ['POST', /^\/groups\/([^/]+)\/boards$/, true, ({ p, b, user }) => {
      const a = access(p[0], user), kind = Object.hasOwn(BOARDS, String(b.kind)) ? b.kind : fail(400, 'missing'), section = mustLead(a, b.section), o = { id: id(), kind }
      if (kind === 'impresa') { if (typeof b.cells?.title !== 'string' || !b.cells.title.trim()) fail(400, 'missing'); if (one("select count(*) n from boards where grp = ? and kind = 'impresa'", p[0]).n >= 100) fail(400, 'toomany') }
      else { if (section === '*') fail(400, 'section'); if (one('select 1 from boards where grp = ? and kind = ? and section = ?', p[0], kind, section)) fail(409, 'exists') }
      tx(() => { run('insert into boards values(?,?,?,?,?)', o.id, p[0], section, kind, Date.now()); write(o, b.cells ?? {}) })
      ping(p[0]); return { ...view(p[0], user), board: o.id }
    }],
    ['PATCH', /^\/boards\/([^/]+)$/, true, ({ p, b, user }) => { const { o, a } = boardOf(p[0], user); mustLead(a, o.section); tx(() => write(o, b.cells)); ping(o.grp); return view(o.grp, user) }],
    ['DELETE', /^\/boards\/([^/]+)$/, true, ({ p, user }) => { const { o, a } = boardOf(p[0], user); mustLead(a, o.section); run('delete from boards where id = ?', o.id); ping(o.grp); return view(o.grp, user) }],
    // Un ragazzo può prendersi un compito libero, lasciarlo e segnarlo fatto. Il resto lo cambiano i capi.
    ['PUT', /^\/boards\/([^/]+)\/tasks\/([^/]+)$/, true, ({ p, b, user }) => {
      const { o, a } = boardOf(p[0], user), row = o.kind === 'impresa' && one('select val from cells where board = ? and key = ?', o.id, 'task.' + p[1]) || fail(404, 'gone'), v = JSON.parse(row.val), mine = v.own === user.id
      if (!a.lead.includes(o.section) && !a.rows.some(r => r.role === 'membro' && ['*', r.section].includes(o.section))) fail(403, 'role')
      if (b.on === true) { if (v.who && !mine) fail(409, 'claimed'); v.who = user.name.slice(0, 30); v.own = user.id }
      else if (!mine) fail(403, 'role')
      else if (b.on === false) { v.who = ''; delete v.own }
      if (b.done !== undefined) v.done = flag(b.done)
      setCell(o.id, 'task.' + p[1], v); ping(o.grp); return view(o.grp, user)
    }],
    ['POST', /^\/groups\/([^/]+)\/notices$/, true, ({ p, b, user }) => { const a = access(p[0], user), n = id(); run('insert into notices values(?,?,?,?,?,?,?)', n, p[0], mustLead(a, b.section), text(b.title, 100), text(b.body, 3000, false), user.id, Date.now()); run('insert into reads values(?,?)', n, user.id); ping(p[0]); return view(p[0], user) }],
    ['PUT', /^\/notices\/([^/]+)\/read$/, true, ({ p, user }) => { const n = one('select * from notices where id = ?', p[0]) ?? fail(404, 'gone'); if (!access(n.grp, user).see.includes(n.section)) fail(404, 'gone'); run('insert or ignore into reads values(?,?)', n.id, user.id); ping(n.grp); return view(n.grp, user) }],
    ['DELETE', /^\/notices\/([^/]+)$/, true, ({ p, user }) => { const n = one('select * from notices where id = ?', p[0]) ?? fail(404, 'gone'); mustLead(access(n.grp, user), n.section); run('delete from notices where id = ?', n.id); ping(n.grp); return view(n.grp, user) }],
  ]

  const send = (res, status, body) => { res.statusCode = status; res.setHeader('content-type', 'application/json; charset=utf-8'); res.setHeader('cache-control', 'no-store'); res.end(JSON.stringify(body)) }
  const read = req => new Promise((ok, no) => { let n = 0; const parts = []; req.on('data', c => { n += c.length; if (n > 65536) { no(new Fail(413, 'long')); req.pause() } else parts.push(c) }); req.on('end', () => { try { const b = parts.length ? JSON.parse(Buffer.concat(parts).toString()) : {}; ok(b && typeof b === 'object' && !Array.isArray(b) ? b : {}) } catch { no(new Fail(400, 'json')) } }); req.on('error', no) })

  async function handle(req, res, next) {
    const path = (req.originalUrl ?? req.url).split('?')[0]
    if (!path.startsWith('/api/') || path.startsWith('/api/news/')) return next()
    try {
      const sub = path.slice(4), token = /(?:^|;\s*)passo=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1], secure = !!req.socket.encrypted || process.env.PASSO_HTTPS === '1'
      const s = token && one('select u.*, s.until from sessions s join users u on u.id = s.user where s.token = ?', sha(token)), user = s && s.until > Date.now() ? s : null
      const watch = /^\/groups\/([^/]+)\/live$/.exec(sub)
      if (watch && req.method === 'GET') {
        if (!user || !one('select 1 from members where grp = ? and user = ?', watch[1], user.id)) fail(403, 'nogroup')
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive', 'x-accel-buffering': 'no' }); res.write('retry: 4000\n\n')
        const set = live.get(watch[1]) ?? new Set(); live.set(watch[1], set.add(res))
        const beat = setInterval(() => res.write(': \n\n'), 25000); beat.unref()
        return void req.on('close', () => { clearInterval(beat); set.delete(res); if (!set.size) live.delete(watch[1]) })
      }
      if (req.method !== 'GET') {
        // Solo le nostre pagine possono scrivere.
        const o = req.headers.origin; if (o && new URL(o).host !== req.headers.host || !String(req.headers['content-type']).startsWith('application/json')) fail(403, 'origin')
      }
      const hit = routes.find(r => r[0] === req.method && r[1].test(sub)) ?? fail(404, 'route')
      if (hit[2] && !user) fail(401, 'login')
      const b = req.method === 'GET' ? {} : await read(req)
      const out = await hit[3]({ p: hit[1].exec(sub).slice(1).map(decodeURIComponent), b, user, token, res, secure, ip: process.env.PASSO_PROXY === '1' ? String(req.headers['x-forwarded-for'] ?? '').split(',').pop().trim() : req.socket.remoteAddress })
      send(res, 200, out)
    } catch (e) {
      if (!(e instanceof Fail)) console.error('[passo]', e)
      send(res, e instanceof Fail ? e.status : 500, { error: e instanceof Fail ? e.code : 'server' })
    }
  }
  return { handle, close: () => { live.forEach(s => s.forEach(r => r.end())); db.close() } }
}
