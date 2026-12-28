import type { Campaign, Ev, L, Move, NewsItem } from './store'

/* ---------- Date ---------- */
export const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const day = (s: string) => new Date(s + 'T12:00')
export const plus = (s: string, n: number) => { const d = day(s); d.setDate(d.getDate() + n); return iso(d) }
const gap = (a: string, b: string) => Math.round((day(b).getTime() - day(a).getTime()) / 86400000)
/** Griglia del mese, lunedì primo se non si chiede la domenica. */
export const monthGrid = (y: number, m: number, sunday = false) => { const first = new Date(y, m, 1, 12), back = (first.getDay() + (sunday ? 0 : 6)) % 7, len = new Date(y, m + 1, 0).getDate(); return Array.from({ length: Math.ceil((back + len) / 7) * 7 }, (_, i) => plus(iso(first), i - back)) }

/* ---------- Anno liturgico (rito romano, calendario italiano) ---------- */
export const easter = (y: number) => {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114
  return iso(new Date(y, Math.floor(n / 31) - 1, (n % 31) + 1, 12))
}
export const advent = (y: number) => { const d = `${y}-11-27`; return plus(d, (7 - day(d).getDay()) % 7) }
export type Colour = 'viola' | 'bianco' | 'verde' | 'rosso' | 'rosa'
export interface Liturgy { name: L; season: L; colour: Colour; cycle: 'A' | 'B' | 'C'; gloria: boolean; alleluia: boolean; feast: boolean }
const FIXED: Record<string, [L, Colour]> = {
  '01-01': [['Maria Madre di Dio', 'Mary, Mother of God'], 'bianco'], '01-06': [['Epifania', 'Epiphany'], 'bianco'], '03-19': [['San Giuseppe', 'Saint Joseph'], 'bianco'], '03-25': [['Annunciazione', 'Annunciation'], 'bianco'],
  '04-23': [['San Giorgio, patrono degli scout', 'Saint George, patron of Scouts'], 'rosso'], '06-24': [['Natività di Giovanni Battista', 'Birth of John the Baptist'], 'bianco'], '06-29': [['Santi Pietro e Paolo', 'Saints Peter and Paul'], 'rosso'], '08-15': [['Assunzione', 'Assumption'], 'bianco'],
  '10-04': [['San Francesco', 'Saint Francis'], 'bianco'], '11-01': [['Tutti i santi', 'All Saints'], 'bianco'], '11-02': [['Commemorazione dei defunti', 'All Souls'], 'viola'], '12-08': [['Immacolata Concezione', 'Immaculate Conception'], 'bianco'], '12-25': [['Natale', 'Christmas'], 'bianco'], '12-26': [['Santo Stefano', 'Saint Stephen'], 'rosso'],
}
/** Giornate che tutti gli scout ricordano, di qualunque associazione. */
export const SCOUT_DAYS: Record<string, L> = { '02-22': ['Thinking Day', 'Thinking Day'], '04-23': ['San Giorgio', 'Saint George’s Day'], '08-01': ['Giornata mondiale del fazzolettone', 'World Scout Scarf Day'] }
const ORD = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX', 'XXI', 'XXII', 'XXIII', 'XXIV', 'XXV', 'XXVI', 'XXVII', 'XXVIII', 'XXIX', 'XXX', 'XXXI', 'XXXII', 'XXXIII', 'XXXIV']
export function liturgy(date: string): Liturgy {
  const y = Number(date.slice(0, 4)), md = date.slice(5), sunday = day(date).getDay() === 0, E = easter(y), A = advent(y)
  const ly = date >= A ? y + 1 : y, cycle = (['C', 'A', 'B'] as const)[ly % 3], from = gap(E, date)
  const epi = `${y}-01-06`, baptism = plus(epi, 7 - day(epi).getDay()), king = plus(A, -7)
  let season: L, colour: Colour, name: L | undefined
  if (date >= A && md < '12-25') { season = ['Avvento', 'Advent']; colour = 'viola'; if (sunday) { const n = gap(A, date) / 7 + 1; name = [`${ORD[n]} domenica di Avvento`, `Advent Sunday ${n}`]; if (n === 3) colour = 'rosa' } }
  else if (md >= '12-25' || date <= baptism) { season = ['Tempo di Natale', 'Christmas season']; colour = 'bianco'; if (sunday) name = md > '12-25' ? ['Santa Famiglia', 'Holy Family'] : date === baptism ? ['Battesimo del Signore', 'Baptism of the Lord'] : ['II domenica dopo Natale', 'Christmas Sunday 2'] }
  else if (from >= -46 && from < 0) { season = from >= -7 ? ['Settimana santa', 'Holy Week'] : ['Quaresima', 'Lent']; colour = 'viola'; if (from === -46) name = ['Mercoledì delle ceneri', 'Ash Wednesday']; if (sunday) { const n = (from + 42) / 7 + 1; name = from === -7 ? ['Domenica delle palme', 'Palm Sunday'] : [`${ORD[n]} domenica di Quaresima`, `Lent Sunday ${n}`]; if (n === 4) colour = 'rosa'; if (from === -7) colour = 'rosso' }
    if (from === -3) { name = ['Giovedì santo', 'Holy Thursday']; colour = 'bianco' } if (from === -2) { name = ['Venerdì santo', 'Good Friday']; colour = 'rosso' } if (from === -1) { name = ['Sabato santo', 'Holy Saturday']; colour = 'viola' } }
  else if (from >= 0 && from <= 49) { season = ['Tempo di Pasqua', 'Easter season']; colour = 'bianco'; if (from === 0) name = ['Pasqua', 'Easter Sunday']; else if (from === 1) name = ['Lunedì dell’Angelo', 'Easter Monday']; else if (from === 42) name = ['Ascensione', 'Ascension']; else if (from === 49) { name = ['Pentecoste', 'Pentecost']; colour = 'rosso' } else if (sunday) name = [`${ORD[from / 7 + 1]} domenica di Pasqua`, `Easter Sunday ${from / 7 + 1}`] }
  else { season = ['Tempo ordinario', 'Ordinary time']; colour = 'verde'; if (from === 56) { name = ['Santissima Trinità', 'Holy Trinity']; colour = 'bianco' } else if (from === 63) { name = ['Corpus Domini', 'Corpus Christi']; colour = 'bianco' } else if (date === king) { name = ['Cristo Re', 'Christ the King']; colour = 'bianco' } else if (sunday) { const n = from < 0 ? gap(baptism, date) / 7 + 1 : 34 - gap(date, king) / 7; name = [`${ORD[n]} domenica del tempo ordinario`, `Ordinary Sunday ${n}`] } }
  const penance = season[1] === 'Advent' || season[1] === 'Lent' || season[1] === 'Holy Week', fx = FIXED[md]
  // Una solennità fissa cede alle domeniche di Avvento, Quaresima e Pasqua.
  const keep = fx && !(sunday && (penance || season[1] === 'Easter season')) && !(from >= -7 && from <= 7)
  if (keep) { name = fx[0]; colour = fx[1] }
  const feast = !!name
  return { name: name ?? season, season, colour, cycle, gloria: keep ? md !== '11-02' : feast && !penance || from === -3, alleluia: !(from >= -46 && from < 0), feast }
}

/* ---------- Conti (centesimi) ---------- */
export const toCents = (s: string) => { const x = s.trim().replace(/\s|€|£/g, ''), n = Number(x.includes(',') ? x.replace(/\./g, '').replace(',', '.') : x); return x && Number.isFinite(n) ? Math.round(n * 100) : null }
export const balance = (m: Move[]) => m.reduce((a, x) => ({ in: a.in + Math.max(0, x.cents), out: a.out + Math.min(0, x.cents), all: a.all + x.cents }), { in: 0, out: 0, all: 0 })
export const campaignSums = (c: Campaign) => { const income = c.items.reduce((a, x) => a + x.price * x.sold, 0), cost = c.items.reduce((a, x) => a + x.cost * x.made, 0) + c.spent; return { income, cost, profit: income - cost } }
export const campFee = (b: { people: number; staff: number; days: number; food: number; fixed: { cents: number }[]; help: number }) => { const total = (b.people + b.staff) * b.days * b.food + b.fixed.reduce((a, x) => a + x.cents, 0); return { total, each: b.people ? Math.max(0, Math.ceil((total - b.help) / b.people / 100) * 100) : 0 } }
export const csv = (rows: (string | number)[][]) => '\ufeff' + rows.map(r => r.map(c => { let s = typeof c === 'number' ? String(c).replace('.', ',') : c; if (typeof c === 'string' && /^[=+\-@\t]/.test(s)) s = "'" + s; return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }).join(';')).join('\r\n')

/* ---------- Turni ---------- */
/** Ogni giorno ciascun gruppo passa al servizio successivo. Con più servizi che gruppi, un gruppo ne copre più d'uno: nessun servizio resta scoperto. */
export const rotate = <G,>(groups: G[], jobs: string[], days: number): (G[])[][] => {
  const g = groups.length, n = jobs.length
  return Array.from({ length: days }, (_, d) => g <= n ? jobs.map((_, j) => g ? [groups[(((j - d) % g) + g) % g]] : []) : jobs.map((_, j) => groups.filter((_, i) => ((i + d) % g) % n === j)))
}

/* ---------- Inviti e calendario ---------- */
export const pack = (e: Ev[]) => { const b = new TextEncoder().encode(JSON.stringify(e.map(x => [x.date, x.title, x.kind, x.time ?? '', x.end ?? '', x.place ?? '', x.note ?? '']))); let s = ''; b.forEach(c => { s += String.fromCharCode(c) }); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') }
const DATE = /^\d{4}-\d{2}-\d{2}$/
export function unpack(s: string): Omit<Ev, 'id'>[] | null {
  try {
    const raw = atob(s.replace(/-/g, '+').replace(/_/g, '/')), a = JSON.parse(new TextDecoder().decode(Uint8Array.from(raw, c => c.charCodeAt(0))))
    if (!Array.isArray(a) || a.length > 200) return null
    const out = a.filter(x => Array.isArray(x) && x.every(y => typeof y === 'string') && DATE.test(x[0]) && x[1]).map(x => ({ date: x[0], title: x[1].slice(0, 120), kind: x[2], time: /^\d\d:\d\d$/.test(x[3]) ? x[3] : undefined, end: DATE.test(x[4]) ? x[4] : undefined, place: x[5]?.slice(0, 160) || undefined, note: x[6]?.slice(0, 1000) || undefined }))
    return out.length ? out : null
  } catch { return null }
}
const esc = (s: string) => s.replace(/[\\;,]/g, '\\$&').replace(/\n/g, '\\n')
export const toIcs = (e: Ev[]) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Passo//IT', ...e.flatMap(x => { const d = x.date.replace(/-/g, ''); return ['BEGIN:VEVENT', `UID:${x.id}@passo`, `DTSTAMP:${d}T000000Z`, ...(x.time ? [`DTSTART:${d}T${x.time.replace(':', '')}00`, ...(x.end ? [`DTEND:${x.end.replace(/-/g, '')}T235900`] : ['DURATION:PT2H'])] : [`DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${plus(x.end ?? x.date, 1).replace(/-/g, '')}`]), `SUMMARY:${esc(x.title)}`, ...(x.place ? [`LOCATION:${esc(x.place)}`] : []), ...(x.note ? [`DESCRIPTION:${esc(x.note)}`] : []), 'END:VEVENT'] }), 'END:VCALENDAR', ''].join('\r\n')
export function fromIcs(text: string): Omit<Ev, 'id'>[] {
  const un = (s: string) => s.replace(/\\n/gi, '\n').replace(/\\([\\;,])/g, '$1'), d8 = (s: string) => `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`
  return text.replace(/\r?\n[ \t]/g, '').split('BEGIN:VEVENT').slice(1).flatMap(b => {
    const get = (k: string) => b.match(new RegExp(`^${k}[^:\\r\\n]*:(.*)$`, 'm'))?.[1].trim(), s = get('DTSTART'), title = get('SUMMARY')
    if (!s || !title || !/^\d{8}/.test(s)) return []
    let date = d8(s), time = /T\d{4}/.test(s) ? `${s.slice(9, 11)}:${s.slice(11, 13)}` : undefined
    if (time && s.endsWith('Z')) { const l = new Date(`${date}T${time}:00Z`); date = iso(l); time = `${String(l.getHours()).padStart(2, '0')}:${String(l.getMinutes()).padStart(2, '0')}` }
    const e = get('DTEND'), last = e && /^\d{8}/.test(e) ? (e.length === 8 ? plus(d8(e), -1) : d8(e)) : undefined
    return [{ date, time, end: last && last > date ? last : undefined, title: un(title).slice(0, 120), place: get('LOCATION') ? un(get('LOCATION')!) : undefined, note: get('DESCRIPTION') ? un(get('DESCRIPTION')!) : undefined, kind: 'altro' }]
  })
}

/* ---------- Notizie ---------- */
export const SOURCES: { id: string; name: string; lang: 'it' | 'fr' | 'de'; site: string }[] = [
  { id: 'agesci', name: 'AGESCI', lang: 'it', site: 'https://www.agesci.it/' }, { id: 'pe', name: 'Proposta Educativa', lang: 'it', site: 'https://pe.agesci.it/' }, { id: 'fiordaliso', name: 'Fiordaliso', lang: 'it', site: 'https://fiordaliso.it/' },
  { id: 'cngei', name: 'CNGEI', lang: 'it', site: 'https://cngei.it/' }, { id: 'sgdf', name: 'Scouts et Guides de France', lang: 'fr', site: 'https://sgdf.fr/' }, { id: 'dpsg', name: 'DPSG', lang: 'de', site: 'https://dpsg.de/' },
]
/** Tiene solo titolo, data e collegamento: per leggere si va sempre al sito che ha scritto. */
export function parseFeed(xml: string, site: string): NewsItem[] {
  const host = new URL(site).hostname.replace(/^www\./, ''), doc = new DOMParser().parseFromString(xml, 'text/xml')
  return [...doc.querySelectorAll('item')].slice(0, 12).flatMap(x => {
    const get = (k: string) => x.querySelector(k)?.textContent?.trim() ?? '', title = get('title').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, '&'), d = new Date(get('pubDate'))
    try { const u = new URL(get('link')); if (!/^https?:$/.test(u.protocol) || !(u.hostname === host || u.hostname.endsWith('.' + host)) || !title) return []; return [{ title, link: u.href, date: isNaN(+d) ? '' : iso(d) }] } catch { return [] }
  })
}
