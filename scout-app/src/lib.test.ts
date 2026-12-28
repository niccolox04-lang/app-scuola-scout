import { describe, expect, it } from 'vitest'
import { SEMAPHORE, addMinutes, backAzimuth, caesar, chord, fromMorse, hm, parseLine, sunTimes, toMorse, walkMinutes } from './lib'

describe('messaggi', () => {
  it('morse andata e ritorno, accenti compresi', () => {
    expect(toMorse('sos')).toBe('... --- ...')
    expect(toMorse('È già  qui')).toBe('. / --. .. .- / --.- ..- ..')
    expect(fromMorse(toMorse('Buona strada 7'))).toBe('BUONA STRADA 7')
    expect(fromMorse('...---')).toBe('?')
  })
  it('cesare si annulla con lo spostamento opposto', () => {
    expect(caesar('xyz', 3)).toBe('ABC')
    expect(caesar(caesar('Campo base!', 7), -7)).toBe('CAMPO BASE!')
  })
  it('semaforo: 26 lettere, tutte diverse', () => {
    const keys = Object.values(SEMAPHORE).map(p => [...p].sort().join())
    expect(keys).toHaveLength(26)
    expect(new Set(keys).size).toBe(26)
  })
})

describe('strada', () => {
  it('tempi di cammino', () => {
    expect(walkMinutes({ km: 8, up: 0, down: 0 })).toBe(120)
    expect(walkMinutes({ km: 8, up: 900, down: 0 })).toBe(240)
    expect(hm(125)).toBe('2h 05')
  })
  it('azimut reciproco e orari oltre mezzanotte', () => {
    expect(backAzimuth(270)).toBe(90)
    expect(addMinutes('23:50', 25)).toBe('00:15')
  })
  it('alba e tramonto a Torino, solstizio d’estate (circa 03:43 e 19:20 UTC)', () => {
    const s = sunTimes(new Date(2026, 5, 21), 45.07, 7.69)!
    const min = (d: Date) => d.getUTCHours() * 60 + d.getUTCMinutes()
    expect(Math.abs(min(s.rise) - (3 * 60 + 43))).toBeLessThan(5)
    expect(Math.abs(min(s.set) - (19 * 60 + 20))).toBeLessThan(5)
  })
  it('sole di mezzanotte a Tromsø', () => {
    expect(sunTimes(new Date(2026, 5, 21), 69.65, 18.96)).toBeNull()
  })
})

describe('canzoniere', () => {
  it('traspone e traduce gli accordi', () => {
    expect(chord('Am7', 2, false)).toBe('Bm7')
    expect(chord('Bb', 1, true)).toBe('Si')
    expect(chord('G/B', -1, true)).toBe('Fa#/La#')
  })
  it('separa accordi e testo', () => {
    expect(parseLine('Fra [C]Mar[G]tino')).toEqual([{ ch: '', tx: 'Fra ' }, { ch: 'C', tx: 'Mar' }, { ch: 'G', tx: 'tino' }])
  })
})
