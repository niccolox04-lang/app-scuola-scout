import { expect, test } from 'vitest'
import { campCells, campOf, chunks, diff, join, kitCells, kitOf, overlay, projCells, projOf } from './cells'

const camp = { name: 'Estivo', start: '2027-07-20', days: 9, place: '', done: ['posto', 'x1'], who: { posto: 'Anna', staff: '' }, extra: [{ id: 'x1', text: 'Bandiera', by: '' }], plan: { '0.1': 'Montaggio', '1.0': '' } }
const kit = [{ id: '12345678', name: 'Tenda', qty: 3, state: 'fix' as const, who: 'EG', since: '2026-12-01' }, { id: 'a', name: 'Accetta', qty: 1, state: 'ok' as const, who: '', since: undefined }]
const proj = { id: 'p', title: 'Zattera', why: 'Provare', due: '', phase: 2, good: '', change: '', tasks: [{ id: '9', text: 'Corde', who: '', by: '', done: false }, { id: '10', text: 'Botti', who: 'Leo', by: '2027-01-10', done: true }] }

test('andata e ritorno: niente si perde e l’ordine resta', () => {
  expect(campOf(campCells(camp))).toEqual({ ...camp, who: { posto: 'Anna' }, plan: { '0.1': 'Montaggio' } })
  expect(kitOf(kitCells(kit))).toEqual(kit); expect(projOf('p', projCells(proj))).toEqual(proj)
})
test('parte solo ciò che cambia', () => {
  const next = { ...camp, days: 10, done: ['x1'], who: {}, extra: [{ id: 'x1', text: 'Bandiera', by: '2027-07-01' }] }
  expect(diff(campCells(camp), campCells(next))).toEqual({ days: 10, 'done.posto': null, 'who.posto': null, 'extra.x1': { by: '2027-07-01' } })
  expect(diff(campCells(camp), campCells(camp))).toEqual({})
  expect(overlay(campCells(camp), diff(campCells(camp), campCells(next)))).toEqual(campCells(next))
})
test('modifiche in coda sopra la copia del gruppo', () => {
  const todo = join(join({}, { 'task.9': { who: 'Ada' } }), { 'task.9': { done: true }, title: 'Zattera 2' })
  expect(todo).toEqual({ 'task.9': { who: 'Ada', done: true }, title: 'Zattera 2' })
  // Intanto un altro ha cambiato la data: restano tutte e due le cose.
  const seen = projOf('p', overlay({ ...projCells(proj), 'task.9': { text: 'Corde', who: '', by: '2027-02-02', done: false } }, todo))
  expect(seen.tasks[0]).toEqual({ id: '9', text: 'Corde', who: 'Ada', by: '2027-02-02', done: true })
  // Un compito tolto da un altro non torna a metà; uno nuovo sì.
  expect(overlay({}, { 'task.9': { done: true }, 'task.n': { text: 'Remi', who: '', by: '', done: false } })).toEqual({ 'task.n': { text: 'Remi', who: '', by: '', done: false } })
})
test('elenchi lunghi divisi in pacchetti', () => {
  const big = kitCells(Array.from({ length: 700 }, (_, i) => ({ id: 'k' + i, name: 'Picchetto '.repeat(5) + i, qty: 1, state: 'ok' as const, who: '' })))
  const parts = chunks(big); expect(parts.length).toBeGreaterThan(3); expect(Object.assign({}, ...parts)).toEqual(big)
  for (const p of parts) { expect(JSON.stringify(p).length).toBeLessThan(20000); expect(Object.keys(p).length).toBeLessThanOrEqual(400) }
  expect(chunks({})).toEqual([])
})
