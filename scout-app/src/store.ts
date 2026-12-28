import { useSyncExternalStore } from 'react'
import type { Exam, WDay } from './calc'
import { SEEDS, sectionOf, type Stage } from './data/sections'

export type Lang = 'it' | 'en'
export type L = [it: string, en: string]

export interface Step { id: string; section: string; seed?: string; text: string; doneAt?: string; note?: string }
export interface Memory { id: string; section: string; date: string; title: string; text: string; photo?: string }
export interface PackItem { id: string; text: string; g: number; done: boolean }
export interface Block { id: string; text: string; min: number }
export interface Meeting { id: string; date: string; title: string; start: string; blocks: Block[]; present: string[] }

export type GroupKind = 'sestiglia' | 'squadriglia' | 'pattuglia'
export interface Group { id: string; kind: GroupKind; name: string; color: string; motto: string; members: { id: string; name: string; role: string }[]; tasks: { id: string; text: string; done: boolean }[] }
export interface Ev { id: string; date: string; end?: string; time?: string; title: string; place?: string; kind: string; note?: string }
/** Importi sempre in centesimi. */
export interface Move { id: string; date: string; what: string; cents: number; cat: string }
export interface Campaign { id: string; name: string; goal: number; spent: number; items: { id: string; name: string; cost: number; price: number; made: number; sold: number }[] }
export interface Kid { id: string; name: string; year?: number; sec?: string; paid?: string; form?: boolean }
export interface Mass { id: string; date: string; title: string; parts: Record<string, { who: string; what: string }>; prayers: string }
export interface Act { id: string; title: string; aim: string; how: string; kit: string; min: number }
export interface NewsItem { title: string; link: string; date: string }

/** Campo: le scadenze si contano dalla partenza, il programma è `giorno.fascia`. */
export interface CampPlan { name: string; start: string; days: number; place: string; done: string[]; who: Record<string, string>; extra: { id: string; text: string; by: string }[]; plan: Record<string, string> }
export interface MenuPlan { people: number; days: number; avoid: string[]; plan: Record<string, string> }
export interface Gear { id: string; name: string; qty: number; state: 'ok' | 'fix' | 'gone'; who: string; since?: string }
export interface Project { id: string; title: string; why: string; due: string; phase: number; tasks: { id: string; text: string; who: string; by: string; done: boolean; mine?: boolean }[]; good: string; change: string }
export interface Weather { at: number; place: string; lat: number; lon: number; days: WDay[]; hours: { t: string; code: number; temp: number; chance: number; gust: number }[] }

/** Preferenze: seguono l'account, se c'è. */
export interface Prefs { shortcuts: Record<string, string[]>; calendar: 'mese' | 'elenco'; sunday: boolean; personal: boolean; calm: boolean }

export interface State {
  v: 1
  lang: Lang
  red: boolean
  big: boolean
  profile: { name: string; assoc: string; section: string } | null
  passages: { section: string; at: string }[]
  steps: Step[]
  memories: Memory[]
  prey: Record<string, string>
  patrol: { name: string; motto: string; members: { id: string; name: string; role: string }[] }
  pack: Record<string, PackItem[]>
  legs: { id: string; name: string; km: number; up: number; down: number }[]
  service: { id: string; date: string; what: string; hours: number }[]
  points: { id: string; date: string; a: string; b: string; c: string }[]
  songs: { id: string; title: string; body: string }[]
  roster: Kid[]
  meetings: Meeting[]
  place: { name: string; lat: number; lon: number } | null
  theme: 'auto' | 'light' | 'dark'
  events: Ev[]
  groups: Group[]
  rota: { kind: GroupKind; start: string; days: number; jobs: string[] }
  cash: Move[]
  campaigns: Campaign[]
  budget: { people: number; staff: number; days: number; food: number; fixed: { id: string; name: string; cents: number }[]; help: number }
  census: { fee: number; deadline: string }
  masses: Mass[]
  prayers: { id: string; title: string; body: string }[]
  acts: Act[]
  spec: Record<string, { goals: { text: string; done: boolean }[]; at?: string }>
  hunt: { promise: string; words: string; read: string[] }
  favs: string[]
  prefs: Prefs
  /** Ha scelto di usare Passo senza account. */
  guest: boolean
  news: Record<string, { at: number; items: NewsItem[] }>
  camp: CampPlan
  menu: MenuPlan
  forms: { docs: { id: string; name: string }[]; got: Record<string, string[]> }
  kit: Gear[]
  projects: Project[]
  exams: Exam[]
  skills: { picked: string[]; mine: string }
  incident: { date: string; done: string[] }
  weather: Weather | null
}

const initial = (): State => ({
  v: 1, lang: navigator.language.toLowerCase().startsWith('it') ? 'it' : 'en', red: false, big: false,
  profile: null, passages: [], steps: [], memories: [], prey: {},
  patrol: { name: '', motto: '', members: [] }, pack: {}, legs: [], service: [], points: [], songs: [],
  roster: [], meetings: [], place: null, theme: 'auto', events: [], groups: [],
  rota: { kind: 'squadriglia', start: '', days: 7, jobs: [] }, cash: [], campaigns: [],
  budget: { people: 24, staff: 5, days: 10, food: 700, fixed: [], help: 0 }, census: { fee: 0, deadline: '' },
  masses: [], prayers: [], acts: [], spec: {}, hunt: { promise: '', words: '', read: [] }, favs: [], news: {},
  prefs: { shortcuts: {}, calendar: 'mese', sunday: false, personal: true, calm: false }, guest: false,
  camp: { name: '', start: '', days: 10, place: '', done: [], who: {}, extra: [], plan: {} }, menu: { people: 24, days: 7, avoid: [], plan: {} },
  forms: { docs: [], got: {} }, kit: [], projects: [], exams: [], skills: { picked: [], mine: '' }, incident: { date: '', done: [] }, weather: null,
})

let state: State
let lang: Lang = 'it'
let saveFailed = false
const listeners = new Set<() => void>()
const emit = () => listeners.forEach(f => f())

/* IndexedDB: una sola chiave, così le foto non urtano i limiti di localStorage. */
const db = () => new Promise<IDBDatabase>((ok, no) => {
  const r = indexedDB.open('passo', 1)
  r.onupgradeneeded = () => r.result.createObjectStore('kv')
  r.onsuccess = () => ok(r.result)
  r.onerror = () => no(r.error)
})
let conn: Promise<IDBDatabase> | undefined
const tx = async <T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>) => {
  const d = await (conn ??= db())
  return new Promise<T>((ok, no) => {
    const t = d.transaction('kv', mode)
    const r = run(t.objectStore('kv'))
    t.oncomplete = () => ok(r.result)
    t.onerror = t.onabort = () => no(t.error)
  })
}

export const kv = { get: <T,>(k: string) => tx<T>('readonly', s => s.get(k)), put: (k: string, v: unknown) => tx('readwrite', s => s.put(v, k)) }

export async function load() {
  let saved: State | undefined
  try { saved = await tx<State>('readonly', s => s.get('state')) } catch { saveFailed = true }
  state = { ...initial(), ...saved, prefs: { ...initial().prefs, ...saved?.prefs } }
  // La vecchia squadriglia singola diventa il primo gruppo.
  if (!state.groups.length && (state.patrol.name || state.patrol.members.length))
    state.groups = [{ id: uid(), kind: 'squadriglia', name: state.patrol.name || 'Squadriglia', color: '#1d6b3f', motto: state.patrol.motto, members: state.patrol.members, tasks: [] }]
  lang = state.lang
  if (!tabs && typeof window !== 'undefined' && 'BroadcastChannel' in window) { tabs = new BroadcastChannel('passo'); tabs.onmessage = () => { load().then(emit) } }
}
// Due schede aperte: chi salva avvisa l'altra, che rilegge invece di riscrivere dati vecchi.
let tabs: BroadcastChannel | undefined

export function set(patch: Partial<State> | ((s: State) => Partial<State>)) {
  if (!state) throw new Error('Dati non ancora caricati')
  state = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) }
  lang = state.lang
  emit()
  const snapshot = state
  tx('readwrite', s => s.put(snapshot, 'state')).then(
    () => { tabs?.postMessage(1); if (saveFailed) { saveFailed = false; emit() } },
    () => { if (!saveFailed) { saveFailed = true; emit() } },
  )
}

export const get = () => state
export const useStore = () => useSyncExternalStore(f => { listeners.add(f); return () => listeners.delete(f) }, get)
export const isSaveFailed = () => saveFailed

/** Testo nella lingua scelta. */
export const t = (it: string, en: string) => (lang === 'it' ? it : en)
export const l = (x: L) => (lang === 'it' ? x[0] : x[1])
export const locale = () => (lang === 'it' ? 'it-IT' : 'en-GB')
export const money = (cents: number) => (cents / 100 || 0).toLocaleString(locale(), { style: 'currency', currency: state?.profile?.assoc === 'uk' ? 'GBP' : 'EUR' })
export const uid = () => Math.random().toString(36).slice(2, 10)
export const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
export const fmtDate = (iso: string) =>
  new Date(iso + 'T12:00').toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' })

const seedSteps = (section: string, stage: Stage): Step[] =>
  SEEDS[stage].map((_, i) => ({ id: uid(), section, seed: `${stage}.${i}`, text: '' }))

export const stepText = (s: Step) => {
  if (!s.seed) return s.text
  const [stage, i] = s.seed.split('.')
  const seed = SEEDS[stage as Stage]?.[Number(i)]
  return seed ? l(seed) : s.text
}

/** Entra in una branca: registra il passaggio e prepara i passi proposti la prima volta. */
export function enterSection(name: string, assoc: string, section: string) {
  const sec = sectionOf(assoc, section)
  set(s => ({
    profile: { name, assoc, section },
    passages: s.passages.some(p => p.section === section) ? s.passages : [...s.passages, { section, at: today() }],
    steps: s.steps.some(x => x.section === section) ? s.steps : [...s.steps, ...seedSteps(section, sec.stage)],
  }))
}

export function restore(json: string): boolean {
  try {
    const d = JSON.parse(json)
    const base = initial()
    if (d?.v !== 1) return false
    for (const k of Object.keys(base) as (keyof State)[]) {
      if (!(k in d)) continue
      if (k === 'profile' ? d[k] !== null && typeof d[k] !== 'object'
        : typeof d[k] !== typeof base[k] || Array.isArray(d[k]) !== Array.isArray(base[k])) return false
    }
    const clean = Object.fromEntries((Object.keys(base) as (keyof State)[]).map(k => [k, d[k] ?? base[k]]))
    set(clean as unknown as State)
    return true
  } catch { return false }
}
export const wipe = () => set({ ...initial(), lang: state.lang })
