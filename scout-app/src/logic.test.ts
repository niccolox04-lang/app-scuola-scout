import { describe, expect, it } from 'vitest'
import { advent, balance, campFee, campaignSums, csv, easter, fromIcs, liturgy, monthGrid, pack, rotate, toCents, toIcs, unpack } from './logic'

describe('anno liturgico', () => {
  it('Pasqua e Avvento noti', () => {
    expect([2024, 2025, 2026, 2027, 2038].map(easter)).toEqual(['2024-03-31', '2025-04-20', '2026-04-05', '2027-03-28', '2038-04-25'])
    expect([2025, 2026, 2022, 2023].map(advent)).toEqual(['2025-11-30', '2026-11-29', '2022-11-27', '2023-12-03'])
  })
  it('domeniche, colori e ciclo', () => {
    const f = (d: string) => { const x = liturgy(d); return [x.name[0], x.colour, x.cycle] }
    expect(f('2026-12-13')).toEqual(['III domenica di Avvento', 'rosa', 'B'])
    expect(f('2026-12-25')).toEqual(['Natale', 'bianco', 'B'])
    expect(f('2026-12-27')).toEqual(['Santa Famiglia', 'bianco', 'B'])
    expect(f('2026-01-11')).toEqual(['Battesimo del Signore', 'bianco', 'A'])
    expect(f('2026-01-18')).toEqual(['II domenica del tempo ordinario', 'verde', 'A'])
    expect(f('2026-02-18')).toEqual(['Mercoledì delle ceneri', 'viola', 'A'])
    expect(f('2026-03-15')).toEqual(['IV domenica di Quaresima', 'rosa', 'A'])
    expect(f('2026-03-29')).toEqual(['Domenica delle palme', 'rosso', 'A'])
    expect(f('2026-05-24')).toEqual(['Pentecoste', 'rosso', 'A'])
    expect(f('2026-06-14')).toEqual(['XI domenica del tempo ordinario', 'verde', 'A'])
    expect(f('2026-11-22')).toEqual(['Cristo Re', 'bianco', 'A'])
  })
  it('gloria e alleluia nei tempi giusti', () => {
    expect(liturgy('2026-03-08')).toMatchObject({ gloria: false, alleluia: false })
    expect(liturgy('2026-12-06')).toMatchObject({ gloria: false, alleluia: true })
    expect(liturgy('2026-06-14')).toMatchObject({ gloria: true, alleluia: true })
    expect(liturgy('2026-12-08')).toMatchObject({ gloria: true })
  })
})
describe('conti', () => {
  it('legge gli importi come si scrivono', () => { expect(['12,50', '1.234,5', '7', '3.20', '€ 4', 'x', ''].map(toCents)).toEqual([1250, 123450, 700, 320, 400, null, null]) })
  it('saldo, autofinanziamento e quota campo', () => {
    const m = (cents: number) => ({ id: '', date: '', what: '', cat: '', cents })
    expect(balance([m(1000), m(-250), m(-50)])).toEqual({ in: 1000, out: -300, all: 700 })
    expect(campaignSums({ id: '', name: '', goal: 0, spent: 500, items: [{ id: '', name: 'torte', cost: 200, price: 500, made: 10, sold: 8 }] })).toEqual({ income: 4000, cost: 2500, profit: 1500 })
    expect(campFee({ people: 20, staff: 4, days: 10, food: 700, fixed: [{ cents: 100000 }], help: 20000 })).toEqual({ total: 268000, each: 12400 })
    expect(campFee({ people: 0, staff: 4, days: 10, food: 700, fixed: [], help: 0 }).each).toBe(0)
  })
  it('CSV sicuro per i fogli di calcolo', () => { expect(csv([['a;b', '=1+1', -3]])).toBe('\ufeff"a;b";\'=1+1;-3') })
})
describe('turni', () => {
  it('ognuno cambia ogni giorno e nessuno resta fuori', () => {
    const r = rotate(['A', 'B', 'C'], ['cucina', 'acqua', 'legna'], 3)
    expect(r[0]).toEqual([['A'], ['B'], ['C']]); expect(r[1]).toEqual([['C'], ['A'], ['B']])
    expect(rotate(['A', 'B', 'C', 'D'], ['x', 'y'], 1)[0]).toEqual([['A', 'C'], ['B', 'D']])
    const few = rotate(['A', 'B', 'C'], ['1', '2', '3', '4', '5'], 3)
    expect(few.flat().every(x => x.length === 1)).toBe(true); expect(new Set(few.map(d => d[4][0])).size).toBe(3)
  })
})
describe('calendario', () => {
  const e = [{ id: '1', date: '2026-07-20', end: '2026-07-30', title: 'Campo, estivo; “forte”', kind: 'campo', place: 'Val Pellice', note: 'riga1\nriga2' }, { id: '2', date: '2026-01-10', time: '15:30', title: 'Riunione', kind: 'riunione' }]
  it('invito andata e ritorno, e rifiuto dei dati rotti', () => {
    expect(unpack(pack(e))!.map(x => x.title)).toEqual(e.map(x => x.title)); expect(unpack(pack(e))![0].end).toBe('2026-07-30')
    expect(unpack('%%%')).toBeNull(); expect(unpack(btoa('[["ieri","x"]]'))).toBeNull()
  })
  it('ics andata e ritorno', () => {
    const b = fromIcs(toIcs(e)); expect(b[0]).toMatchObject({ date: '2026-07-20', end: '2026-07-30', title: e[0].title, place: 'Val Pellice', note: 'riga1\nriga2' }); expect(b[1]).toMatchObject({ date: '2026-01-10', time: '15:30' }); expect(b[1].end).toBeUndefined()
  })
  it('griglia del mese', () => { const g = monthGrid(2026, 1); expect(g[0]).toBe('2026-01-26'); expect(g).toHaveLength(35) })
})
