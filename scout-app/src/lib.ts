/** Funzioni pure: nessun accesso a DOM o stato, tutte coperte da test. */

export const MORSE: Record<string, string> = {
  A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....', I: '..', J: '.---',
  K: '-.-', L: '.-..', M: '--', N: '-.', O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...', T: '-',
  U: '..-', V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..',
  0: '-----', 1: '.----', 2: '..---', 3: '...--', 4: '....-', 5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.',
  '.': '.-.-.-', ',': '--..--', '?': '..--..',
}
const FROM_MORSE = Object.fromEntries(Object.entries(MORSE).map(([k, v]) => [v, k]))

/** Toglie accenti e porta in maiuscolo. */
export const plain = (s: string) =>
  s.replace(/ß/g, 'ss').replace(/[łŁ]/g, 'l').replace(/[øØ]/g, 'o').replace(/[æÆ]/g, 'ae')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()

export const toMorse = (s: string) =>
  plain(s).trim().split(/\s+/).map(w => [...w].map(c => MORSE[c]).filter(Boolean).join(' ')).filter(Boolean).join(' / ')

export const fromMorse = (s: string) =>
  s.trim().split(/\s*\/\s*/).map(w => w.split(/\s+/).filter(Boolean).map(c => FROM_MORSE[c] ?? '?').join('')).join(' ')

export const caesar = (s: string, shift: number) =>
  [...plain(s)].map(c => {
    const i = c.charCodeAt(0) - 65
    return i >= 0 && i < 26 && c.length === 1 ? String.fromCharCode(65 + (((i + shift) % 26) + 26) % 26) : c
  }).join('')

/** Semaforo: posizioni 0-7 in senso orario viste da chi guarda, 0 = in basso. */
export const SEMAPHORE: Record<string, [number, number]> = {
  A: [1, 0], B: [2, 0], C: [3, 0], D: [4, 0], E: [0, 5], F: [0, 6], G: [0, 7],
  H: [2, 1], I: [3, 1], K: [1, 4], L: [1, 5], M: [1, 6], N: [1, 7],
  O: [3, 2], P: [2, 4], Q: [2, 5], R: [2, 6], S: [2, 7],
  T: [3, 4], U: [3, 5], Y: [3, 6], J: [4, 6], V: [4, 7], W: [5, 6], X: [5, 7], Z: [7, 6],
}

export interface Leg { km: number; up: number; down: number }
/** Tempo di cammino in minuti (metodo DIN 33466): 4 km/h, 300 m/h in salita, 500 m/h in discesa. */
export const walkMinutes = ({ km, up, down }: Leg) => {
  const flat = km / 4, height = up / 300 + down / 500
  return Math.round((Math.max(flat, height) + Math.min(flat, height) / 2) * 60)
}
export const hm = (min: number) => `${Math.floor(min / 60)}h ${String(Math.round(min % 60)).padStart(2, '0')}`

export const backAzimuth = (d: number) => (d + 180) % 360

/** Alba e tramonto (equazione solare standard). null quando il sole non sorge o non tramonta. */
export function sunTimes(date: Date, lat: number, lon: number): { rise: Date; set: Date } | null {
  const rad = Math.PI / 180
  const noonUtc = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), 12)
  const n = Math.round(noonUtc / 86400000 + 2440587.5 - 2451545)
  const J = n - lon / 360
  const M = (357.5291 + 0.98560028 * J) % 360
  const C = 1.9148 * Math.sin(M * rad) + 0.02 * Math.sin(2 * M * rad) + 0.0003 * Math.sin(3 * M * rad)
  const L = (M + C + 282.9372) % 360
  const transit = 2451545 + J + 0.0053 * Math.sin(M * rad) - 0.0069 * Math.sin(2 * L * rad)
  const sinD = Math.sin(L * rad) * Math.sin(23.4397 * rad)
  const cosD = Math.cos(Math.asin(sinD))
  const cosH = (Math.sin(-0.833 * rad) - Math.sin(lat * rad) * sinD) / (Math.cos(lat * rad) * cosD)
  if (Math.abs(cosH) > 1) return null
  const h = Math.acos(cosH) / rad / 360
  const toDate = (j: number) => new Date((j - 2440587.5) * 86400000)
  return { rise: toDate(transit - h), set: toDate(transit + h) }
}

const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const FLATS: Record<string, string> = { Db: 'C#', Eb: 'D#', Gb: 'F#', Ab: 'G#', Bb: 'A#', Cb: 'B', Fb: 'E' }
const ITALIAN: Record<string, string> = { C: 'Do', D: 'Re', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Si' }
/** Traspone un accordo inglese (Am7, F#/C#) e lo scrive, se richiesto, in notazione italiana. */
export const chord = (c: string, by: number, italian: boolean) =>
  c.replace(/(^|\/)([A-G])([#b]?)/g, (_, pre: string, n: string, acc: string) => {
    const i = NOTES.indexOf(FLATS[n + acc] ?? n + acc)
    if (i < 0) return pre + n + acc
    const out = NOTES[(((i + by) % 12) + 12) % 12]
    return pre + (italian ? ITALIAN[out[0]] + out.slice(1) : out)
  })

/** "[C]Fra Mar[G]tino" -> coppie accordo/testo. */
export const parseLine = (line: string) => {
  const parts: { ch: string; tx: string }[] = []
  let last = 0, ch = ''
  for (const m of line.matchAll(/\[([^\]]+)\]/g)) {
    const tx = line.slice(last, m.index)
    if (tx || ch) parts.push({ ch, tx })
    ch = m[1]; last = m.index + m[0].length
  }
  parts.push({ ch, tx: line.slice(last) })
  return parts
}

/** "20:30" + minuti -> "21:05" */
export const addMinutes = (time: string, min: number) => {
  const [h, m] = time.split(':').map(Number)
  const t = (((h * 60 + m + min) % 1440) + 1440) % 1440
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`
}
