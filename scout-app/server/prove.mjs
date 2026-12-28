/** Riempie l'archivio di prova con un gruppo inventato. Prima `npm run prove`, poi `node server/prove.mjs`. Parla solo con 127.0.0.1:5190. */
const BASE = 'http://127.0.0.1:5190/api'
export const TEST = { password: 'prova-prova-1', capo: 'capo@prova.test', ragazza: 'lupetta@prova.test', genitore: 'genitore@prova.test' }
const who = () => {
  let cookie = ''
  return async (method, path, body) => {
    const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', cookie }, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}), signal: AbortSignal.timeout(8000) })
    cookie = r.headers.get('set-cookie')?.split(';')[0] ?? cookie
    const out = await r.json()
    if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(out)}`)
    return out
  }
}
const at = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const capo = who(), ragazza = who(), genitore = who()
const make = (c, email, name) => c('POST', '/auth/register', { email, name, password: TEST.password, age: true })
await make(capo, TEST.capo, 'Akela Prova'); await make(ragazza, TEST.ragazza, 'Marta'); await make(genitore, TEST.genitore, 'Papà di Marta')
const { group } = await capo('POST', '/groups', { name: 'Valle Prova 1', city: 'Borgo Finto', assoc: 'agesci', section: 'agesci-coca' })
const codes = (await capo('GET', '/groups/' + group)).codes
await ragazza('POST', '/join', { code: codes['agesci-lc'], role: 'membro' }); await genitore('POST', '/join', { code: codes['agesci-lc'], role: 'genitore', child: 'Marta' })
const waiting = (await capo('GET', '/groups/' + group)).people.filter(p => p.status === 'wait')
await capo('PATCH', '/members/' + waiting.find(p => p.role === 'membro').id, { status: 'ok' })
const lc = 'agesci-lc', eg = 'agesci-eg', rs = 'agesci-rs', cc = 'agesci-coca'
for (const e of [
  { section: '*', date: at(2), time: '15:30', title: 'Festa di gruppo e falò', kind: 'altro', place: 'Prato della cascina', note: 'Portate una torcia e una tazza.' },
  { section: lc, date: at(9), time: '16:00', title: 'Riunione di branco', kind: 'riunione', place: 'Tana' },
  { section: lc, date: at(16), end: at(17), time: '09:00', title: 'Caccia nel bosco grande', kind: 'uscita', place: 'Rifugio dei tre faggi' },
  { section: eg, date: at(10), time: '15:00', title: 'Impresa: il ponte tibetano', kind: 'riunione', place: 'Sede' },
  { section: rs, date: at(20), end: at(22), title: 'Route d’inverno', kind: 'campo', place: 'Alta Valle Finta' },
  { section: cc, date: at(5), time: '21:00', title: 'Comunità Capi', kind: 'coca', place: 'Sede' },
  { section: '*', date: at(23), time: '10:00', title: 'Messa di gruppo', kind: 'messa', place: 'San Rocco' }]) await capo('POST', `/groups/${group}/events`, { weeks: 1, items: e.kind === 'uscita' ? ['Corda da 20 metri', 'Tè per venti'] : [], ...e })
await capo('POST', `/groups/${group}/notices`, { section: lc, title: 'Fazzolettone e scarponcini', body: 'Alla caccia si cammina tre ore: scarponcini già usati, per favore.' })
const mine = await ragazza('GET', '/groups/' + group)
await ragazza('PUT', `/events/${mine.events[0].id}/rsvp`, { answer: 'si', note: '' })
console.log('Archivio di prova pronto')
