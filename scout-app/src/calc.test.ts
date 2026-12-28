import { expect, test } from 'vitest'
import { alarms, altAz, byShadow, deal, dms, dome, moonAge, moonLight, onMap, proposeMenu, riverWidth, severe, shopping, slope, studyPlan, type WDay } from './calc'
import { ALLERGENS, BRING, DISHES, GOODS, TONGUES, WORDS } from './data/camp'
import { PHRASES, SKY, TALK } from './data/world'

test('cielo: la Polare sta a nord, alta quanto la latitudine', () => {
  for (const h of [0, 6, 12, 18]) { const p = altAz(2.53, 89.26, new Date(Date.UTC(2026, 6, 10, h)), 45, 9); expect(Math.abs(p.alt - 45)).toBeLessThan(1); expect(Math.min(p.az, 360 - p.az)).toBeLessThan(1.5) }
})
test('cielo: al passaggio in meridiano una stella è a sud, a 90 - lat + dec', () => {
  // Sirio, 45°N 0°E: si cerca il momento più alto della giornata.
  const best = Array.from({ length: 1440 }, (_, m) => altAz(6.752, -16.72, new Date(Date.UTC(2026, 0, 1, 0, m)), 45, 0)).sort((a, b) => b.alt - a.alt)[0]
  expect(best.alt).toBeCloseTo(28.28, 1); expect(Math.abs(best.az - 180)).toBeLessThan(.5)
  // Al 1° gennaio Sirio culmina intorno a mezzanotte: a Greenwich poco dopo le 0.
  expect(altAz(6.752, -16.72, new Date(Date.UTC(2026, 0, 1, 0, 3)), 45, 0).alt).toBeGreaterThan(28)
  expect(altAz(6.752, -16.72, new Date(Date.UTC(2026, 0, 1, 18)), 45, 0).az).toBeLessThan(180)
})
test('cupola: nord in alto, est a sinistra', () => { expect(dome(0, 0).y).toBeCloseTo(-1); expect(dome(0, 90).x).toBeCloseTo(-1); expect(dome(90, 123).x).toBeCloseTo(0) })
test('luna: piena il 24 dicembre 2026, nuova il 12 agosto 2026 (eclissi)', () => {
  expect(moonLight(moonAge(new Date(Date.UTC(2026, 11, 24, 1))))).toBeGreaterThan(.98)
  expect(moonLight(moonAge(new Date(Date.UTC(2026, 7, 12, 17))))).toBeLessThan(.02)
})
test('misure', () => { expect(byShadow(1.5, 2, 12)).toBe(9); expect(byShadow(1, 0, 5)).toBe(0); expect(riverWidth(20, 10, 9)).toBe(18); expect(onMap(4, 25000)).toBe(1000); expect(slope(50, 500)).toBe(10) })
test('studio: salta i giorni di scout e finisce in tempo', () => {
  const e = { id: 'a', subject: 'Storia', date: '2027-01-10', pages: 45, done: 5 }, r = studyPlan(e, new Set(['2027-01-02', '2027-01-03']), '2027-01-01')
  expect(r.days).toBe(7); expect(r.per).toBe(6); expect(r.skipped).toBe(2); expect(r.plan['2027-01-02']).toBeUndefined(); expect(Object.values(r.plan).reduce((a, b) => a + b, 0)).toBe(40)
  // Se tutti i giorni sono occupati, si studia comunque.
  expect(studyPlan({ ...e, date: '2027-01-02' }, new Set(['2027-01-01']), '2027-01-01').per).toBe(40)
  expect(studyPlan({ ...e, date: '2027-01-01' }, new Set(), '2027-01-01').days).toBe(0)
})
test('squadre: tutti dentro, numeri pari', () => { const t = deal(Array.from({ length: 11 }, (_, i) => i), 3); expect(t.flat().sort((a, b) => a - b)).toHaveLength(11); expect(t.map(x => x.length)).toEqual([4, 4, 3]); expect(deal([1], 0)).toEqual([[1]]) })
test('menù: niente allergeni esclusi, spesa sommata', () => {
  const plan = proposeMenu(DISHES, 6, ['glutine', 'latte', 'carne', 'pesce'])
  expect(Object.keys(plan)).toHaveLength(18)
  for (const id of Object.values(plan)) expect(DISHES.find(d => d.id === id)!.tags.some(x => ['glutine', 'latte', 'carne', 'pesce'].includes(x))).toBe(false)
  const s = Object.fromEntries(shopping({ '0.1': 'pomodoro', '1.1': 'ragu', '5.1': 'ragu' }, DISHES, 10, 2)); expect(s.pasta).toBe(2200); expect(s.macinato).toBe(700)
})
test('ricette: ogni ingrediente esiste e gli allergeni evidenti sono dichiarati', () => {
  const has: Record<string, string[]> = { glutine: ['pasta', 'pane', 'cous', 'biscotti', 'avena'], latte: ['latte', 'formaggio', 'grana'], uova: ['uova'], pesce: ['tonno'], sedano: ['sedano'], maiale: ['salsiccia'], carne: ['pollo', 'macinato', 'spezzatino', 'salsiccia'] }
  for (const d of DISHES) { for (const [g] of d.ing) expect(GOODS[g], `${d.id}: ${g}`).toBeTruthy(); for (const t of d.tags) expect(ALLERGENS[t]).toBeTruthy(); for (const [a, goods] of Object.entries(has)) if (d.ing.some(([g]) => goods.includes(g))) expect(d.tags, `${d.id} contiene ${a}`).toContain(a) }
})
test('meteo: soglie', () => {
  const d: WDay = { date: '2027-07-01', code: 1, max: 24, min: 14, feels: 25, rain: 0, chance: 0, gust: 20, uv: 4 }
  expect(alarms(d)).toEqual([]); expect(severe(alarms({ ...d, code: 95 }))).toBe(2); expect(alarms({ ...d, gust: 72 })).toEqual(['wind2']); expect(severe(alarms({ ...d, gust: 50 }))).toBe(1); expect(alarms({ ...d, feels: 40, min: 25 })).toEqual(['heat2'])
})
test('coordinate in gradi', () => { expect(dms(44.22994, 'N', 'S')).toBe('44° 13′ 48″ N'); expect(dms(-0.5, 'E', 'O')).toBe('0° 30′ 0″ O'); expect(dms(9.99999, 'E', 'O')).toBe('10° 0′ 0″ E') })
test('traduzioni complete', () => {
  for (const b of BRING) expect(b).toHaveLength(TONGUES.length); for (const [k] of TONGUES) expect(Object.values(WORDS[k]).every(Boolean)).toBe(true)
  for (const p of PHRASES) for (const x of p.list) expect(x).toHaveLength(TALK.length)
  for (const f of SKY) for (const i of f.lines.flat()) expect(f.stars[i], f.id).toBeTruthy()
})
