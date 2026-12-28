import { createServer, type Server } from 'node:http'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'
// @ts-expect-error il server è in JavaScript
import { createApi } from './api.mjs'

vi.setConfig({ testTimeout: 30_000 }) // cifrare le password è lento apposta
let srv: Server, base = '', api: { handle: (a: unknown, b: unknown, c: () => void) => void; close: () => void }
beforeAll(async () => { api = createApi(':memory:', { limits: false }); srv = createServer((q, r) => api.handle(q, r, () => { r.statusCode = 404; r.end() })); await new Promise<void>(k => srv.listen(0, k)); base = `http://localhost:${(srv.address() as { port: number }).port}/api` })
afterAll(() => { srv.close(); api.close() })

const client = () => {
  let cookie = ''
  return async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', cookie, ...headers }, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}) })
    const c = r.headers.get('set-cookie'); if (c) cookie = c.split(';')[0]
    return { status: r.status, set: c, ...(await r.json()) }
  }
}
const person = async (name: string) => { const c = client(); const r = await c('POST', '/auth/register', { email: `${name}@prova.test`, name, password: 'fazzolettone', age: true }); expect(r.status).toBe(200); return { c, recovery: r.recovery as string } }
const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10)

test('un gruppo intero: inviti, approvazioni, permessi, presenze', async () => {
  const [akela, lupo, mamma, capo, esploratore, fuori] = (await Promise.all(['akela', 'lupo', 'mamma', 'capo', 'esplo', 'fuori'].map(person))).map(p => p.c)
  const g = (await akela('POST', '/groups', { name: 'Prova 1', city: 'Torino', assoc: 'agesci', section: 'agesci-lc' })).group
  let v = await akela('GET', '/groups/' + g)
  expect(v.admin).toBe(true); expect(Object.keys(v.codes)).toHaveLength(5)
  const lc = v.codes['agesci-lc'], eg = v.codes['agesci-eg']
  expect((await fuori('GET', '/invite/' + lc.toLowerCase())).name).toBe('Prova 1')
  expect((await fuori('GET', '/invite/AAAA-AAAA')).status).toBe(404)

  expect((await lupo('POST', '/join', { code: lc, role: 'admin' })).status).toBe(400)
  await lupo('POST', '/join', { code: lc, role: 'membro' }); await mamma('POST', '/join', { code: lc, role: 'genitore', child: 'Luca' }); await capo('POST', '/join', { code: lc, role: 'capo' }); await esploratore('POST', '/join', { code: eg, role: 'membro' })
  expect((await lupo('POST', '/join', { code: lc, role: 'membro' })).error).toBe('already')
  // Finché nessuno approva, non si vede niente.
  expect((await lupo('GET', '/groups/' + g)).status).toBe(403)

  v = await akela('GET', '/groups/' + g)
  const find = (n: string) => v.people.find((p: { name: string }) => p.name === n).id
  const ids = { capo: find('capo'), lupo: find('lupo'), mamma: find('mamma'), esplo: find('esplo'), akela: find('akela') }
  expect((await lupo('PATCH', '/members/' + ids.lupo, { status: 'ok' })).status).toBe(403)
  await akela('PATCH', '/members/' + ids.capo, { role: 'capo' })
  // Il capo approva i suoi, non nomina altri capi, non tocca le altre branche.
  expect((await capo('PATCH', '/members/' + ids.lupo, { role: 'capo' })).error).toBe('adminonly')
  expect((await capo('PATCH', '/members/' + ids.lupo, {})).status).toBe(200)
  expect((await capo('PATCH', '/members/' + ids.mamma, {})).status).toBe(200)
  expect((await capo('PATCH', '/members/' + ids.esplo, {})).status).toBe(403)
  expect((await capo('PATCH', '/members/' + ids.akela, { role: 'membro' })).status).toBe(403)
  await akela('PATCH', '/members/' + ids.esplo, {})

  const ev = { title: 'Riunione', kind: 'riunione', date: day(3), time: '15:30', section: 'agesci-lc', items: ['Merenda'] }
  expect((await lupo('POST', `/groups/${g}/events`, ev)).status).toBe(403)
  expect((await capo('POST', `/groups/${g}/events`, { ...ev, section: 'agesci-eg' })).status).toBe(403)
  expect((await capo('POST', `/groups/${g}/events`, { ...ev, section: '*' })).status).toBe(403)
  expect((await capo('POST', `/groups/${g}/events`, { ...ev, date: '2026-02-31' })).error).toBe('date')
  v = await capo('POST', `/groups/${g}/events`, { ...ev, weeks: 3 })
  expect(v.events).toHaveLength(3)
  await capo('POST', `/groups/${g}/events`, { ...ev, title: 'Staff', section: 'agesci-coca' })
  await akela('POST', `/groups/${g}/events`, { ...ev, title: 'Festa', section: '*' })
  const seen = async (c: typeof lupo) => (await c('GET', '/groups/' + g)).events.map((e: { title: string }) => e.title).sort()
  expect(await seen(lupo)).toEqual(['Festa', 'Riunione', 'Riunione', 'Riunione'])
  expect(await seen(esploratore)).toEqual(['Festa'])
  expect(await seen(capo)).toContain('Staff')
  expect((await fuori('GET', '/groups/' + g)).status).toBe(403)

  const e = v.events[0].id
  v = await lupo('PUT', `/events/${e}/rsvp`, { answer: 'si' })
  const mine = v.events.find((x: { id: string }) => x.id === e)
  expect(mine.count).toEqual({ si: 1, no: 0, wait: 3 }); expect(mine.answers).toBeUndefined(); expect(v.people).toBeUndefined(); expect(v.codes).toBeUndefined()
  await mamma('PUT', `/events/${e}/rsvp`, { answer: 'no', note: 'febbre' })
  v = await capo('GET', '/groups/' + g)
  expect(v.events.find((x: { id: string }) => x.id === e).answers).toContainEqual({ name: 'Luca', answer: 'no', note: 'febbre' })
  expect((await esploratore('PUT', `/events/${e}/rsvp`, { answer: 'si' })).status).toBe(404)
  const item = mine.items[0].id
  await lupo('PUT', '/items/' + item, { on: true }); expect((await mamma('PUT', '/items/' + item, { on: true })).error).toBe('claimed')
  expect((await lupo('DELETE', '/events/' + e)).status).toBe(403)

  v = await capo('POST', `/groups/${g}/notices`, { section: 'agesci-lc', title: 'Scarponi', body: 'Portateli' })
  expect((await esploratore('GET', '/groups/' + g)).notices).toHaveLength(0)
  await lupo('PUT', `/notices/${v.notices[0].id}/read`); expect((await capo('GET', '/groups/' + g)).notices[0].reads).toBe(2)

  // L'ultimo amministratore non può sparire lasciando il gruppo senza guida.
  expect((await akela('DELETE', '/members/' + ids.akela)).error).toBe('lastadmin')
  expect((await akela('PATCH', '/members/' + ids.akela, { role: 'capo' })).error).toBe('lastadmin')
  expect((await akela('DELETE', '/me', { password: 'fazzolettone' })).error).toBe('lastadmin')
  await akela('PATCH', '/members/' + ids.capo, { role: 'admin' })
  expect((await akela('DELETE', '/me', { password: 'sbagliata' })).status).toBe(401)
  expect((await akela('DELETE', '/me', { password: 'fazzolettone' })).status).toBe(200)
  expect((await akela('GET', '/me')).user).toBeNull()
  v = await capo('POST', `/groups/${g}/codes`, { section: 'agesci-lc' })
  expect(v.codes['agesci-lc']).not.toBe(lc); expect((await fuori('GET', '/invite/' + lc)).status).toBe(404)
  await capo('DELETE', '/members/' + ids.lupo); expect((await lupo('GET', '/groups/' + g)).status).toBe(403)
})

test('account: errori, recupero, sessioni', async () => {
  const { c, recovery } = await person('rover'), anon = client()
  expect((await anon('POST', '/auth/register', { email: 'ROVER@prova.test', name: 'x', password: 'fazzolettone', age: true })).error).toBe('taken')
  expect((await anon('POST', '/auth/register', { email: 'a@b.it', name: 'x', password: 'corta', age: true })).error).toBe('weak')
  expect((await anon('POST', '/auth/register', { email: 'a@b.it', name: 'x', password: 'fazzolettone' })).error).toBe('age')
  expect((await anon('POST', '/auth/login', { email: 'rover@prova.test', password: 'sbagliata' })).error).toBe('wrong')
  expect((await anon('POST', '/auth/login', { email: 'nessuno@prova.test', password: 'sbagliata' })).error).toBe('wrong')
  expect((await anon('GET', '/groups/x')).status).toBe(401)
  const r = await anon('POST', '/auth/reset', { email: 'rover@prova.test', code: recovery.toLowerCase(), password: 'nuovapassword' })
  expect(r.status).toBe(200); expect(r.set).toMatch(/HttpOnly; SameSite=Lax/); expect(r.recovery).not.toBe(recovery)
  expect((await c('GET', '/me')).user).toBeNull()
  expect((await client()('POST', '/auth/reset', { email: 'rover@prova.test', code: recovery, password: 'ancoranuova1' })).error).toBe('badcode')
  // Un altro sito non può scrivere al posto nostro.
  expect((await anon('PATCH', '/me', { name: 'x' }, { origin: 'https://altrove.test' })).status).toBe(403)
  expect((await anon('PATCH', '/me', { name: 'x' }, { 'content-type': 'text/plain' })).status).toBe(403)
})

test('troppi tentativi si fermano', async () => {
  const strict = createApi(':memory:'), s = createServer((q, r) => strict.handle(q, r, () => r.end())); await new Promise<void>(k => s.listen(0, k))
  const codes: number[] = []
  for (let i = 0; i < 10; i++) codes.push((await fetch(`http://localhost:${(s.address() as { port: number }).port}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"email":"a@b.it","password":"x"}' })).status)
  s.close(); strict.close()
  expect(codes.slice(0, 8).every(x => x === 401)).toBe(true); expect(codes[9]).toBe(429)
})

test('passaggi in auto: li offrono gli adulti, i posti finiscono, i nomi restano riservati', async () => {
  const [capo, mamma, papa, uno, due, estraneo] = (await Promise.all(['ridecapo', 'ridemamma', 'ridepapa', 'rideuno', 'ridedue', 'rideno'].map(person))).map(p => p.c)
  const g = (await capo('POST', '/groups', { name: 'Auto 1', city: 'Torino', assoc: 'agesci', section: 'agesci-eg' })).group
  let v = await capo('GET', '/groups/' + g); const c = v.codes['agesci-eg']
  await mamma('POST', '/join', { code: c, role: 'genitore', child: 'Gaia' }); await papa('POST', '/join', { code: c, role: 'genitore', child: 'Leo' }); await uno('POST', '/join', { code: c, role: 'membro' }); await due('POST', '/join', { code: c, role: 'membro' })
  v = await capo('GET', '/groups/' + g); for (const p of v.people.filter((x: { status: string }) => x.status === 'wait')) await capo('PATCH', '/members/' + p.id, {})
  v = await capo('POST', `/groups/${g}/events`, { title: 'Uscita', kind: 'uscita', date: day(5), section: 'agesci-eg' }); const ev = v.events[0].id
  const offer = { place: 'Piazza', seats: 1, way: 'andata' }
  expect((await uno('POST', `/events/${ev}/rides`, offer)).error).toBe('adults')
  expect((await estraneo('POST', `/events/${ev}/rides`, offer)).status).toBe(403)
  expect((await mamma('POST', `/events/${ev}/rides`, { ...offer, seats: 0 })).status).toBe(400)
  expect((await mamma('POST', `/events/${ev}/rides`, { ...offer, place: ' ' })).status).toBe(400)
  v = await mamma('POST', `/events/${ev}/rides`, offer); const r = v.events[0].rides[0]
  expect(r).toMatchObject({ driver: 'ridemamma', way: 'andata', seats: 1, used: 0, mine: true })
  expect((await mamma('POST', `/events/${ev}/rides`, offer)).error).toBe('oneride')
  expect((await mamma('PUT', '/rides/' + r.id, { on: true })).status).toBe(400)
  expect((await uno('PUT', '/rides/' + r.id, { on: true })).events[0].rides[0]).toMatchObject({ used: 1, in: true })
  expect((await uno('PUT', '/rides/' + r.id, { on: true })).events[0].rides[0].used).toBe(1)
  expect((await due('PUT', '/rides/' + r.id, { on: true })).error).toBe('full')
  expect((await estraneo('PUT', '/rides/' + r.id, { on: true })).status).toBe(403)
  // I nomi: chi guida e i capi sì, gli altri no.
  expect((await mamma('GET', '/groups/' + g)).events[0].rides[0].riders).toEqual(['rideuno'])
  expect((await capo('GET', '/groups/' + g)).events[0].rides[0].riders).toEqual(['rideuno'])
  expect((await due('GET', '/groups/' + g)).events[0].rides[0].riders).toBeUndefined()
  // Chi esce dal gruppo lascia libero il posto; chi guida porta via l'auto.
  const mine = (await uno('GET', '/me')).memberships[0].id; await uno('DELETE', '/members/' + mine)
  expect((await capo('GET', '/groups/' + g)).events[0].rides[0].used).toBe(0)
  // Chi offre un'auto lascia il posto che aveva preso in un'altra.
  await papa('PUT', '/rides/' + r.id, { on: true }); v = await papa('POST', `/events/${ev}/rides`, { ...offer, seats: 4 })
  expect(v.events[0].rides.map((x: { used: number }) => x.used)).toEqual([0, 0])
  expect((await due('DELETE', '/rides/' + r.id)).status).toBe(403)
  expect((await papa('DELETE', '/rides/' + r.id)).status).toBe(403)
  expect((await capo('DELETE', '/rides/' + r.id)).events[0].rides).toHaveLength(1)
})

test('campo, magazzino e imprese condivisi: chi vede, chi cambia, modifiche insieme', async () => {
  const [admin, capo, altro, lupo, due, mamma, fuori] = (await Promise.all(['bdadmin', 'bdcapo', 'bdaltro', 'bdlupo', 'bddue', 'bdmamma', 'bdfuori'].map(person))).map(p => p.c)
  const g = (await admin('POST', '/groups', { name: 'Tavole 1', city: 'Torino', assoc: 'agesci', section: 'agesci-coca' })).group, lc = 'agesci-lc', eg = 'agesci-eg'
  let v = await admin('GET', '/groups/' + g); const codes = v.codes
  await capo('POST', '/join', { code: codes[lc], role: 'capo' }); await altro('POST', '/join', { code: codes[eg], role: 'capo' }); await lupo('POST', '/join', { code: codes[lc], role: 'membro' }); await due('POST', '/join', { code: codes[lc], role: 'membro' }); await mamma('POST', '/join', { code: codes[lc], role: 'genitore', child: 'Ada' })
  for (const p of (await admin('GET', '/groups/' + g)).people.filter((x: { status: string }) => x.status === 'wait')) await admin('PATCH', '/members/' + p.id, {})
  type Board = { id: string; kind: string; section: string; can: boolean; join: boolean; cells: Record<string, any> }
  const boards = async (c: typeof capo): Promise<Board[]> => (await c('GET', '/groups/' + g)).boards

  // Campo: solo capi della branca e amministratori.
  const camp = { kind: 'campo', section: lc, cells: { name: 'Vacanze di branco', start: day(30), days: 8, 'done.posto': true, 'extra.a1': { text: 'Bandiera', by: '' }, 'plan.0.1': 'Montaggio' } }
  expect((await lupo('POST', `/groups/${g}/boards`, camp)).status).toBe(403)
  expect((await altro('POST', `/groups/${g}/boards`, camp)).status).toBe(403)
  expect((await admin('POST', `/groups/${g}/boards`, { ...camp, section: '*' })).error).toBe('section')
  const c1 = (await capo('POST', `/groups/${g}/boards`, camp)).board as string
  expect((await admin('POST', `/groups/${g}/boards`, camp)).error).toBe('exists')
  expect(await boards(lupo)).toEqual([]); expect(await boards(mamma)).toEqual([]); expect(await boards(altro)).toEqual([])
  expect((await lupo('PATCH', '/boards/' + c1, { cells: { days: 9 } })).status).toBe(404)
  expect((await fuori('PATCH', '/boards/' + c1, { cells: { days: 9 } })).status).toBe(403)
  // Due capi insieme: restano entrambe le modifiche, anche sulla stessa voce.
  await Promise.all([capo('PATCH', '/boards/' + c1, { cells: { 'who.posto': 'Anna', 'extra.a1': { by: day(10) } } }), admin('PATCH', '/boards/' + c1, { cells: { days: 9, 'extra.a1': { text: 'Bandiera nuova' }, 'done.posto': null } })])
  expect((await boards(capo))[0].cells).toEqual({ name: 'Vacanze di branco', start: day(30), days: 9, 'who.posto': 'Anna', 'extra.a1': { text: 'Bandiera nuova', by: day(10) }, 'plan.0.1': 'Montaggio' })
  // Una modifica sbagliata non passa, nemmeno a metà.
  for (const cells of [{ days: 5, start: '2026-02-31' }, { days: 5, boh: 1 }, { days: 5, 'extra.': { text: 'x' } }, { days: 5, constructor: 'x' }, { days: 5, 'done.x': 'sì' }, { days: 5, name: 'x'.repeat(61) }, { days: 99 }, null]) expect((await capo('PATCH', '/boards/' + c1, { cells })).status).toBe(400)
  expect((await boards(capo))[0].cells.days).toBe(9)
  // Chi cambia qualcosa che non c'è più non lo fa rinascere.
  await capo('PATCH', '/boards/' + c1, { cells: { 'extra.a1': null } }); await admin('PATCH', '/boards/' + c1, { cells: { 'extra.a1': { by: day(2) } } })
  expect((await boards(capo))[0].cells['extra.a1']).toBeUndefined()

  // Magazzino della Comunità capi: lo vedono i capi di ogni branca.
  await capo('POST', `/groups/${g}/boards`, { kind: 'magazzino', section: 'agesci-coca', cells: { 'kit.t1': { name: 'Tenda', qty: 2, state: 'ok', who: '' } } })
  expect((await boards(altro)).map(b => b.kind)).toEqual(['magazzino']); expect(await boards(lupo)).toEqual([])

  // Imprese: la branca le vede, i ragazzi si prendono i compiti, i capi cambiano il resto.
  expect((await capo('POST', `/groups/${g}/boards`, { kind: 'impresa', section: lc, cells: {} })).status).toBe(400)
  const im = (await capo('POST', `/groups/${g}/boards`, { kind: 'impresa', section: lc, cells: { title: 'Una zattera', phase: 2, 'task.k1': { text: 'Corde', who: '', by: '', done: false }, 'task.k2': { text: 'Botti', who: 'Leo', by: '', done: false } } })).board as string
  const task = async (c: typeof capo, k = 'k1') => (await boards(c)).find(b => b.id === im)!.cells['task.' + k]
  expect((await boards(mamma))[0]).toMatchObject({ can: false, join: false }); expect((await boards(lupo))[0]).toMatchObject({ can: false, join: true }); expect((await boards(altro)).some(b => b.id === im)).toBe(false)
  expect((await lupo('PATCH', '/boards/' + im, { cells: { title: 'Mia' } })).status).toBe(403); expect((await lupo('DELETE', '/boards/' + im)).status).toBe(403)
  expect((await mamma('PUT', `/boards/${im}/tasks/k1`, { on: true })).status).toBe(403); expect((await altro('PUT', `/boards/${im}/tasks/k1`, { on: true })).status).toBe(404)
  expect((await lupo('PUT', `/boards/${im}/tasks/k1`, { done: true })).status).toBe(403); expect((await lupo('PUT', `/boards/${im}/tasks/k2`, { on: true })).error).toBe('claimed'); expect((await lupo('PUT', `/boards/${im}/tasks/zz`, { on: true })).status).toBe(404)
  await lupo('PUT', `/boards/${im}/tasks/k1`, { on: true })
  expect(await task(lupo)).toEqual({ text: 'Corde', who: 'bdlupo', by: '', done: false, mine: true }); expect(await task(due)).toEqual({ text: 'Corde', who: 'bdlupo', by: '', done: false })
  expect((await due('PUT', `/boards/${im}/tasks/k1`, { on: true })).error).toBe('claimed'); expect((await due('PUT', `/boards/${im}/tasks/k1`, { on: false })).status).toBe(403)
  await lupo('PUT', `/boards/${im}/tasks/k1`, { done: true }); await capo('PATCH', '/boards/' + im, { cells: { 'task.k1': { by: day(4) }, title: null } })
  expect(await task(lupo)).toEqual({ text: 'Corde', who: 'bdlupo', by: day(4), done: true, mine: true }); expect((await boards(lupo))[0].cells.title).toBe('Una zattera')
  // Se il capo dà il compito a un altro, non è più suo; chi esce lascia liberi i compiti.
  await capo('PATCH', '/boards/' + im, { cells: { 'task.k1': { who: 'Leo' } } }); expect((await task(lupo)).mine).toBeUndefined()
  await capo('PATCH', '/boards/' + im, { cells: { 'task.k1': { who: '' } } }); await due('PUT', `/boards/${im}/tasks/k1`, { on: true }); await due('DELETE', '/members/' + (await due('GET', '/me')).memberships[0].id)
  expect((await task(capo)).who).toBe('')
  await lupo('PUT', `/boards/${im}/tasks/k1`, { on: true }); expect((await lupo('DELETE', '/me', { password: 'fazzolettone' })).status).toBe(200)
  expect((await task(capo)).who).toBe('')
  expect((await capo('DELETE', '/boards/' + im)).boards.map((b: Board) => b.kind).sort()).toEqual(['campo', 'magazzino'])
})
