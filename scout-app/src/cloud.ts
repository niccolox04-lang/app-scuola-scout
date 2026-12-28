import { useSyncExternalStore } from 'react'
import { kv, get, set, t, type Ev, type Prefs, type State } from './store'

export type Role = 'admin' | 'capo' | 'membro' | 'genitore'
export interface Membership { id: string; group: string; name: string; city: string; assoc: string; section: string; role: Role; status: 'wait' | 'ok'; child: string }
export interface GEvent extends Ev {
  section: string; author: string; can: boolean
  count: { si: number; no: number; wait: number }
  mine: { answer: 'si' | 'no'; note: string } | null
  items: { id: string; text: string; taken: string; mine: boolean }[]
  rides: { id: string; driver: string; way: 'tutto' | 'andata' | 'ritorno'; place: string; seats: number; used: number; mine: boolean; in: boolean; can: boolean; riders?: string[] }[]
  answers?: { name: string; answer: 'si' | 'no'; note: string }[]
  missing?: string[]
}
export interface Notice { id: string; section: string; title: string; body: string; at: number; author: string; can: boolean; read: boolean; reads?: number }
export interface Person { id: string; name: string; section: string; role: Role; child: string; status: 'wait' | 'ok'; at: number; self: boolean }
export type BoardKind = 'campo' | 'magazzino' | 'impresa'
/** Un lavoro condiviso. `can`: lo cambia tutto; `join`: può prendersi un compito. */
export interface Board { id: string; kind: BoardKind; section: string; can: boolean; join: boolean; cells: Record<string, unknown> }
export interface GroupData {
  group: { id: string; name: string; city: string; assoc: string }
  me: { id: string; section: string; role: Role }[]
  admin: boolean; lead: string[]; manage: string[]; see: string[]
  events: GEvent[]; notices: Notice[]; boards?: Board[]; people?: Person[]; codes?: Record<string, string>
}
export interface Cloud { user: { id: string; email: string; name: string; prefs: Partial<Prefs> } | null; memberships: Membership[]; active: string | null; data: GroupData | null; online: boolean }

const empty: Cloud = { user: null, memberships: [], active: null, data: null, online: true }
let cloud = empty
const subs = new Set<() => void>()
const put = (p: Partial<Cloud>) => { cloud = { ...cloud, ...p }; subs.forEach(f => f()); void kv.put('cloud', cloud).catch(() => {}) }
export const useCloud = () => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f) }, () => cloud)
export const getCloud = () => cloud
export const watchCloud = (f: () => void) => { subs.add(f) }
/** Prima di uscire si mandano le modifiche in coda; dopo, la coda si svuota. */
export const hooks = { leave: async () => {}, left: () => {} }

const WORDS: Record<string, [string, string]> = {
  offline: ['Non riesco a raggiungere il gruppo. Controlla la connessione e riprova.', 'I can’t reach the group. Check your connection and try again.'],
  wrong: ['Email o password non corrispondono.', 'Email and password do not match.'], badcode: ['Email o codice di recupero non corrispondono.', 'Email and recovery code do not match.'],
  taken: ['Questa email ha già un account: accedi.', 'This email already has an account: sign in.'], email: ['Questa email non sembra completa.', 'This email looks incomplete.'],
  weak: ['La password deve avere almeno 10 caratteri.', 'The password needs at least 10 characters.'], age: ['Conferma l’età per continuare.', 'Confirm your age to continue.'],
  slow: ['Troppi tentativi. Aspetta qualche minuto.', 'Too many attempts. Wait a few minutes.'], nocode: ['Questo codice non esiste più. Chiedi al tuo capo quello nuovo.', 'This code no longer exists. Ask your leader for the new one.'],
  already: ['Sei già in questa branca, o la richiesta è in attesa.', 'You are already in this section, or your request is waiting.'], lastadmin: ['Sei l’unico amministratore: prima nominane un altro.', 'You are the only administrator: appoint another one first.'],
  adminonly: ['Questo può farlo solo un amministratore del gruppo.', 'Only a group administrator can do this.'], role: ['Non hai il permesso per farlo.', 'You are not allowed to do this.'], claimed: ['Se n’è già occupato qualcun altro.', 'Someone else is already on it.'],
  missing: ['Manca qualcosa: controlla i campi.', 'Something is missing: check the fields.'], long: ['Il testo è troppo lungo.', 'The text is too long.'], date: ['Controlla le date.', 'Check the dates.'], name: ['Il nome non corrisponde.', 'The name does not match.'],
  full: ['L’auto è già piena.', 'The car is already full.'], adults: ['I passaggi li offrono solo genitori e capi.', 'Only parents and leaders can offer lifts.'], oneride: ['Hai già offerto un passaggio: togli quello e rifallo.', 'You already offered a lift: remove it and add it again.'],
  exists: ['Questa branca ne ha già uno condiviso.', 'This section already shares one.'], toomany: ['Sono troppe voci per un lavoro solo.', 'That is too many entries for one board.'],
  gone: ['Non c’è più: forse è stato eliminato.', 'It is gone: it may have been deleted.'], nogroup: ['Non fai più parte di questo gruppo.', 'You are no longer in this group.'], login: ['Accedi di nuovo per continuare.', 'Sign in again to continue.'],
}
export class ApiError extends Error { constructor(public code: string) { super((w => t(w[0], w[1]))(WORDS[code] ?? ['Qualcosa non ha funzionato. Riprova.', 'Something went wrong. Try again.'])) } }

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let r: Response, out: { error?: string }
  try {
    r = await fetch('/api' + path, { method, headers: { 'content-type': 'application/json' }, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}), signal: AbortSignal.timeout(15000) })
    if (!r.headers.get('content-type')?.includes('json')) throw 0
    out = await r.json()
  } catch { if (cloud.online) put({ online: false }); throw new ApiError('offline') }
  if (!cloud.online) put({ online: true })
  if (!r.ok) { if (out.error === 'login') { put({ user: null, memberships: [], data: null, active: null }); listen() } throw new ApiError(out.error ?? 'server') }
  return out as T
}

type Me = Pick<Cloud, 'user' | 'memberships'>
const settle = (m: Me) => {
  const ok = m.memberships.filter(x => x.status === 'ok'), active = m.memberships.some(x => x.group === cloud.active) ? cloud.active : (ok[0] ?? m.memberships[0])?.group ?? null
  put({ user: m.user, memberships: m.memberships, active, data: active && ok.some(x => x.group === active) && cloud.data?.group.id === active ? cloud.data : null })
  listen()
}
/** Rilegge account e gruppo. In mancanza di rete resta l'ultima copia. */
let changes = 0
export async function refresh(): Promise<void> {
  try {
    const seen = changes
    settle(await call<Me>('GET', '/me'))
    if (cloud.active && cloud.memberships.some(m => m.group === cloud.active && m.status === 'ok')) {
      const d = await call<GroupData>('GET', '/groups/' + cloud.active)
      // Una modifica partita nel frattempo è più recente di questa copia: si rilegge.
      if (seen !== changes) return refresh()
      if (d.group.id === cloud.active) put({ data: d })
    }
  } catch { /* si riprova al prossimo segnale */ }
}

/* Aggiornamenti dal vivo: il server dice solo «è cambiato qualcosa», poi si rilegge. */
let stream: EventSource | null = null, watching = ''
function listen() {
  const want = cloud.user && cloud.active && document.visibilityState === 'visible' ? cloud.active : ''
  if (want === watching && (!stream || stream.readyState !== 2)) return
  stream?.close(); stream = null; watching = want
  if (want) { stream = new EventSource(`/api/groups/${want}/live`); stream.onmessage = () => void refresh() }
}
export async function start() {
  try { cloud = { ...empty, ...await kv.get<Cloud>('cloud') } } catch { /* niente copia salvata */ }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void refresh(); else listen() })
  addEventListener('online', () => void refresh())
  void refresh()
}

const prefsIn = (p?: Partial<Prefs>) => { if (p && Object.keys(p).length) set(s => ({ prefs: { ...s.prefs, ...p } })) }
const enter = async (m: Me) => { settle(m); prefsIn(m.user?.prefs); await refresh() }
export const register = async (b: { name: string; email: string; password: string; age: boolean }) => { const r = await call<Me & { recovery: string }>('POST', '/auth/register', b); await enter(r); savePrefs({}); return r.recovery }
export const login = async (email: string, password: string) => enter(await call<Me>('POST', '/auth/login', { email, password }))
export const reset = async (b: { email: string; code: string; password: string }) => { const r = await call<Me & { recovery: string }>('POST', '/auth/reset', b); await enter(r); return r.recovery }
export const logout = async () => { await hooks.leave(); await call('POST', '/auth/logout'); hooks.left(); cloud = { ...empty }; put({}); listen() }
export const updateMe = async (b: { name?: string; old?: string; password?: string }) => settle(await call<Me>('PATCH', '/me', b))
export const deleteMe = async (password: string) => { await call('DELETE', '/me', { password }); hooks.left(); cloud = { ...empty }; put({}); listen() }
export const savePrefs = (p: Partial<Prefs>) => { set((s: State) => ({ prefs: { ...s.prefs, ...p } })); if (cloud.user) void call('PATCH', '/me', { prefs: get().prefs }).catch(() => {}) }

export const createGroup = async (b: { name: string; city: string; assoc: string; section: string }) => { const r = await call<Me & { group: string }>('POST', '/groups', b); cloud = { ...cloud, active: r.group }; await enter(r) }
export const peek = (code: string) => call<{ name: string; city: string; assoc: string; section: string }>('GET', '/invite/' + encodeURIComponent(code))
export const join = async (b: { code: string; role: Role; child?: string }) => { const r = await call<Me & { group: string }>('POST', '/join', b); if (!cloud.memberships.some(m => m.status === 'ok')) cloud = { ...cloud, active: r.group }; await enter(r) }
export const choose = async (group: string) => { put({ active: group, data: null }); listen(); await refresh() }
export const leave = async (id: string) => enter(await call<Me>('DELETE', '/members/' + id))
export const deleteGroup = async (id: string, name: string) => enter(await call<Me>('DELETE', '/groups/' + id, { name }))
/** Ogni modifica restituisce il gruppo aggiornato. */
export const change = async (method: string, path: string, body?: unknown) => { const d = await call<GroupData & { board?: string }>(method, path, body); changes++; if (d.group.id === cloud.active) put({ data: d }); return d }
