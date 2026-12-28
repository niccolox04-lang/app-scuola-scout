import type { CampPlan, Gear, Project } from './store'

/** Un lavoro condiviso è fatto di caselle: chiave → valore. Il server ha le stesse regole in `BOARDS`. */
export type Cells = Record<string, unknown>
type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)
const under = <T>(c: Cells, p: string) => Object.entries(c).filter(([k]) => k.startsWith(p)).map(([k, v]) => [k.slice(p.length), v as T] as const)
const put = (p: string, o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== '').map(([k, v]) => [p + k, v]))

export const campCells = (c: CampPlan): Cells => ({ ...put('', { name: c.name, start: c.start, days: c.days, place: c.place }), ...Object.fromEntries(c.done.map(x => ['done.' + x, true])), ...put('who.', c.who), ...put('plan.', c.plan), ...Object.fromEntries(c.extra.map(x => ['extra.' + x.id, { text: x.text, by: x.by }])) })
export const campOf = (c: Cells): CampPlan => ({
  name: '', start: '', days: 10, place: '', ...Object.fromEntries(['name', 'start', 'days', 'place'].filter(k => k in c).map(k => [k, c[k]])),
  done: under<boolean>(c, 'done.').filter(x => x[1]).map(x => x[0]), who: Object.fromEntries(under<string>(c, 'who.')), plan: Object.fromEntries(under<string>(c, 'plan.')),
  extra: under<{ text: string; by?: string }>(c, 'extra.').map(([id, x]) => ({ id, text: x.text, by: x.by ?? '' })),
})
export const kitCells = (k: Gear[]): Cells => Object.fromEntries(k.map(x => ['kit.' + x.id, { name: x.name, qty: x.qty, state: x.state, who: x.who, since: x.since ?? '' }]))
export const kitOf = (c: Cells): Gear[] => under<Partial<Gear>>(c, 'kit.').map(([id, x]) => ({ id, name: x.name ?? '', qty: x.qty ?? 1, state: x.state ?? 'ok', who: x.who ?? '', since: x.since || undefined }))
export const projCells = (p: Project): Cells => ({ title: p.title, why: p.why, due: p.due, phase: p.phase, good: p.good, change: p.change, ...Object.fromEntries(p.tasks.map(x => ['task.' + x.id, { text: x.text, who: x.who, by: x.by, done: x.done }])) })
export const projOf = (id: string, c: Cells): Project => ({
  id, title: '', why: '', due: '', phase: 0, good: '', change: '', ...Object.fromEntries(['title', 'why', 'due', 'phase', 'good', 'change'].filter(k => k in c).map(k => [k, c[k]])),
  tasks: under<Partial<Project['tasks'][number]>>(c, 'task.').map(([k, x]) => ({ id: k, text: x.text ?? '', who: x.who ?? '', by: x.by ?? '', done: x.done ?? false, ...(x.mine ? { mine: true } : {}) })),
})

/** Solo ciò che cambia: `null` toglie la casella, un oggetto porta solo i campi toccati. */
export function diff(a: Cells, b: Cells): Cells {
  const out: Cells = {}
  for (const k of Object.keys(a)) if (!(k in b)) out[k] = null
  for (const [k, v] of Object.entries(b)) {
    const old = a[k]
    if (isObj(v) && isObj(old)) { const d = Object.fromEntries(Object.entries(v).filter(([f, x]) => x !== old[f])); if (Object.keys(d).length) out[k] = d }
    else if (v !== old) out[k] = v
  }
  return out
}
/** Somma due modifiche ancora da mandare. */
export const join = (a: Cells = {}, b: Cells): Cells => { const out = { ...a }; for (const [k, v] of Object.entries(b)) { const old = out[k]; out[k] = isObj(v) && isObj(old) ? { ...old, ...v } : v } return out }
/** Quello che si vede: la copia del gruppo con sopra le modifiche ancora da mandare. */
export function overlay(cells: Cells, todo?: Cells): Cells {
  if (!todo) return cells
  const out = { ...cells }
  for (const [k, v] of Object.entries(todo)) {
    const old = out[k]
    if (v === null) delete out[k]
    else if (!isObj(v)) out[k] = v
    else if (isObj(old)) { out[k] = { ...old, ...v, ...('who' in v && v.who !== old.who ? { mine: undefined } : {}) } }
    else if ('text' in v || 'name' in v) out[k] = v
  }
  return out
}
/** Pacchetti piccoli: il server accetta al massimo 64 kB per volta. */
export function chunks(c: Cells): Cells[] {
  const out: Cells[] = []; let size = Infinity
  for (const [k, v] of Object.entries(c)) { const n = JSON.stringify([k, v]).length; if (size + n > 15000) { out.push({}); size = 0 } out[out.length - 1][k] = v; size += n }
  return out
}
