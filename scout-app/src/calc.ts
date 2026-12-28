import { plus } from './logic'

/** Calcoli delle sezioni più nuove: funzioni pure, tutte coperte da test. */

/* ---------- Cielo ---------- */
const RAD = Math.PI / 180
const julian = (d: Date) => d.getTime() / 86400000 + 2440587.5
/** Altezza e azimut (da nord verso est) di una stella: ascensione retta in ore, declinazione in gradi. */
export function altAz(ra: number, dec: number, d: Date, lat: number, lon: number) {
  const gmst = 18.697374558 + 24.06570982441908 * (julian(d) - 2451545), H = ((gmst + lon / 15 - ra) * 15) * RAD, D = dec * RAD, F = lat * RAD
  const alt = Math.asin(Math.sin(D) * Math.sin(F) + Math.cos(D) * Math.cos(F) * Math.cos(H))
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(F) - Math.tan(D) * Math.cos(F)) / RAD + 180
  return { alt: alt / RAD, az: ((az % 360) + 360) % 360 }
}
/** Cupola vista da sdraiati: nord in alto, est a sinistra. Raggio 1 = orizzonte. */
export const dome = (alt: number, az: number) => { const r = (90 - alt) / 90; return { x: -r * Math.sin(az * RAD), y: -r * Math.cos(az * RAD) } }
/** 0 = luna nuova, 0,5 = piena. */
export const moonAge = (d: Date) => { const p = (julian(d) - 2451550.1) / 29.530588853; return p - Math.floor(p) }
export const moonLight = (p: number) => (1 - Math.cos(2 * Math.PI * p)) / 2

/* ---------- Misure a occhio ---------- */
export const byShadow = (stick: number, stickShadow: number, shadow: number) => stickShadow > 0 ? stick * shadow / stickShadow : 0
/** Largo il fiume quanto il lato lontano di due triangoli simili. */
export const riverWidth = (ab: number, bc: number, cd: number) => bc > 0 ? cd * ab / bc : 0
export const onMap = (cm: number, scale: number) => cm * scale / 100
export const slope = (up: number, along: number) => along > 0 ? up / along * 100 : 0

/* ---------- Scuola ---------- */
export interface Exam { id: string; subject: string; date: string; pages: number; done: number }
/** Divide le pagine che restano sui giorni liberi prima della prova. I giorni di scout restano liberi, se ce ne sono altri. */
export function studyPlan(e: Exam, busy: Set<string>, from: string) {
  const all: string[] = []; for (let d = from; d < e.date && all.length < 400; d = plus(d, 1)) all.push(d)
  const free = all.filter(d => !busy.has(d)), days = free.length ? free : all, left = Math.max(0, e.pages - e.done), per = days.length ? Math.ceil(left / days.length) : left
  const plan: Record<string, number> = {}; let r = left
  for (const d of days) { if (!r) break; plan[d] = Math.min(per, r); r -= plan[d] }
  return { left, days: days.length, per, plan, skipped: free.length ? all.length - free.length : 0 }
}

/* ---------- Squadre ---------- */
export const deal = <T,>(names: T[], n: number, rnd = Math.random) => {
  const b = [...names]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [b[i], b[j]] = [b[j], b[i]] }
  return Array.from({ length: Math.max(1, n) }, (_, i) => b.filter((_, k) => k % Math.max(1, n) === i))
}

/* ---------- Menù ---------- */
export interface Recipe { id: string; meal: 'm' | 'p' | 'd'; tags: string[]; ing: [string, number][] }
export const shopping = (plan: Record<string, string>, book: Recipe[], people: number, days: number) => {
  const sum = new Map<string, number>()
  for (const [k, id] of Object.entries(plan)) { if (Number(k.split('.')[0]) >= days) continue; book.find(r => r.id === id)?.ing.forEach(([n, q]) => sum.set(n, (sum.get(n) ?? 0) + q * people)) }
  return [...sum]
}
/** Riempie il menù senza gli allergeni indicati e senza ripetere finché si può. */
export const proposeMenu = (book: Recipe[], days: number, avoid: string[]) => {
  const ok = book.filter(r => !r.tags.some(x => avoid.includes(x))), out: Record<string, string> = {}
  const mains = ok.filter(r => r.meal === 'p'), first = ok.filter(r => r.meal === 'm')
  for (let d = 0; d < days; d++) {
    if (first.length) out[`${d}.0`] = first[d % first.length].id
    if (mains.length) { out[`${d}.1`] = mains[(d * 2) % mains.length].id; out[`${d}.2`] = mains[(d * 2 + 1) % mains.length].id }
  }
  return out
}

/* ---------- Meteo ---------- */
export interface WDay { date: string; code: number; max: number; min: number; feels: number; rain: number; chance: number; gust: number; uv: number }
export type Alarm = 'storm' | 'wind2' | 'wind1' | 'rain' | 'heat2' | 'heat1' | 'cold' | 'uv' | 'snow'
/** Soglie di prudenza scelte per chi dorme in tenda: non sostituiscono le allerte ufficiali. */
export const alarms = (d: WDay): Alarm[] => [
  ...(d.code >= 95 ? ['storm' as const] : []), ...(d.gust >= 70 ? ['wind2' as const] : d.gust >= 45 ? ['wind1' as const] : []), ...(d.rain >= 20 ? ['rain' as const] : []),
  ...([71, 73, 75, 77, 85, 86].includes(d.code) ? ['snow' as const] : []), ...(d.feels >= 38 ? ['heat2' as const] : d.feels >= 32 ? ['heat1' as const] : []), ...(d.min <= 2 ? ['cold' as const] : []), ...(d.uv >= 6 ? ['uv' as const] : []),
]
export const severe = (a: Alarm[]) => a.some(x => x === 'storm' || x === 'wind2' || x === 'heat2') ? 2 : a.length ? 1 : 0

/** Gradi, primi e secondi: come li legge ad alta voce chi chiede aiuto. */
export const dms = (v: number, pos: string, neg: string) => { const s = Math.round(Math.abs(v) * 3600); return `${Math.floor(s / 3600)}° ${Math.floor(s % 3600 / 60)}′ ${s % 60}″ ${v < 0 ? neg : pos}` }
