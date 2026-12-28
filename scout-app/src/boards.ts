import { useSyncExternalStore } from 'react'
import { campCells, campOf, chunks, diff, join, kitCells, kitOf, overlay, type Cells } from './cells'
import { change, getCloud, hooks, useCloud, watchCloud, type ApiError, type Board, type BoardKind } from './cloud'
import { kv, set, t, useStore, type CampPlan, type Gear } from './store'
import { drop, say } from './ui'

/* Le modifiche si vedono subito e partono poco dopo. Senza rete aspettano qui, anche se si chiude l'app. */
interface Box { user: string; todo: Record<string, Cells>; pick: Partial<Record<BoardKind, string>> }
let box: Box = { user: '', todo: {}, pick: {} }, busy = false, timer: ReturnType<typeof setTimeout> | undefined
const subs = new Set<() => void>()
const put = (p: Partial<Box>, keep = true) => { box = { ...box, ...p }; subs.forEach(f => f()); if (keep) void kv.put('outbox', { user: box.user, todo: box.todo }).catch(() => {}) }
const waiting = () => Object.keys(box.todo).length > 0
const soon = (ms: number) => { clearTimeout(timer); timer = setTimeout(() => void flush(), ms) }
const forget = (id: string) => { const { [id]: _, ...todo } = box.todo; put({ todo }) }

export function edit(id: string, patch: Cells) {
  if (!Object.keys(patch).length) return
  put({ user: getCloud().user?.id ?? '', todo: { ...box.todo, [id]: join(box.todo[id], patch) } }); soon(700)
}
async function flush() {
  clearTimeout(timer); timer = undefined
  if (busy || !waiting() || getCloud().user?.id !== box.user) return
  busy = true; let later = 300
  try {
    for (const [id, cells] of Object.entries(box.todo)) {
      const part = chunks(cells)[0]
      try {
        await change('PATCH', '/boards/' + id, { cells: part })
        // Quello che è stato ritoccato durante l'invio resta in coda.
        const rest = Object.fromEntries(Object.entries(box.todo[id] ?? {}).filter(([k, v]) => v !== part[k] || !(k in part)))
        if (Object.keys(rest).length) put({ todo: { ...box.todo, [id]: rest } }); else forget(id)
      } catch (e) {
        if (['offline', 'login', 'server'].includes((e as ApiError).code)) { later = 20000; break }
        forget(id); say((e as Error).message)
      }
    }
  } finally { busy = false }
  if (waiting()) soon(later)
}
export async function startBoards() {
  try { box = { ...box, ...await kv.get<Box>('outbox') } } catch { /* niente in coda */ }
  hooks.leave = flush; hooks.left = () => put({ user: '', todo: {}, pick: {} })
  watchCloud(() => { const me = getCloud().user?.id; if (!me || !waiting()) return; if (me !== box.user) return put({ user: me, todo: {} }); if (!busy && !timer) soon(1000) })
  addEventListener('online', () => { if (waiting()) soon(200) })
  if (waiting()) soon(2000)
}

const useBox = () => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f) }, () => box)
export function useBoards(kind: BoardKind): (Board & { late: boolean })[] {
  const { data, user } = useCloud(), b = useBox(), todo = b.user === user?.id ? b.todo : {}
  return (data?.boards ?? []).filter(x => x.kind === kind).map(x => ({ ...x, cells: overlay(x.cells, todo[x.id]), late: x.id in todo }))
}
/** Quale campo o magazzino si sta guardando: uno del gruppo, o quello rimasto su questo dispositivo (''). */
export function usePlace(kind: BoardKind) {
  const { data } = useCloud(), boards = useBoards(kind), pick = useBox().pick[kind]
  const board = pick === '' ? undefined : boards.find(x => x.id === pick) ?? boards.find(x => data?.me.some(m => m.section === x.section)) ?? boards[0]
  return { kind, boards, board, pick: (id: string) => put({ pick: { ...box.pick, [kind]: id } }, false) }
}
export type Place = ReturnType<typeof usePlace>

export async function shareBoard(kind: BoardKind, section: string, cells: Cells) {
  const [first = {}, ...rest] = chunks(cells), id = (await change('POST', `/groups/${getCloud().active}/boards`, { kind, section, cells: first })).board!
  try { for (const x of rest) await change('PATCH', '/boards/' + id, { cells: x }) } catch (e) { await change('DELETE', '/boards/' + id).catch(() => {}); throw e }
  return id
}
export const unshare = async (id: string) => { await change('DELETE', '/boards/' + id); forget(id) }

export function useCamp() {
  const s = useStore(), place = usePlace('campo'), b = place.board, c = b ? campOf(b.cells) : s.camp
  return { c, place, save: (p: Partial<CampPlan>) => b ? edit(b.id, diff(campCells(c), campCells({ ...c, ...p }))) : set(x => ({ camp: { ...x.camp, ...p } })) }
}
export function useKit() {
  const s = useStore(), place = usePlace('magazzino'), b = place.board, kit = b ? kitOf(b.cells) : s.kit
  return { kit, place, save: (next: Gear[]) => b ? edit(b.id, diff(kitCells(kit), kitCells(next))) : set({ kit: next }),
    drop: (x: Gear) => { if (!b) return drop('kit', x.id); edit(b.id, { ['kit.' + x.id]: null }); say(t('Eliminato', 'Deleted'), () => edit(b.id, kitCells([x]))) } }
}
