import { useEffect, useLayoutEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { INK, on } from './art'
import { get, locale, set, t, type State } from './store'
import { anySection, type World } from './data/sections'
import { toCents } from './logic'
import { Icon } from './icons'

export const go = (path: string) => { location.hash = '/' + path }
export const useRoute = () => useSyncExternalStore(
  f => { addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) },
  () => location.hash.replace(/^#\/?/, ''))

type Undo = Partial<State> | (() => void)
let toast: { text: string; undo?: Undo } | null = null
let timer: ReturnType<typeof setTimeout>
const subs = new Set<() => void>()
export const say = (text: string, undo?: Undo) => {
  toast = { text, undo }; subs.forEach(f => f())
  clearTimeout(timer); timer = setTimeout(() => { toast = null; subs.forEach(f => f()) }, undo ? 7000 : 3500)
}
/** Toglie un elemento da una lista dello stato e offre di annullare. */
export function drop<K extends 'steps' | 'memories' | 'legs' | 'service' | 'points' | 'songs' | 'roster' | 'meetings' | 'events' | 'groups' | 'cash' | 'campaigns' | 'masses' | 'prayers' | 'acts' | 'kit' | 'projects' | 'exams'>(key: K, id: string) {
  const before = get()[key]
  set({ [key]: (before as { id: string }[]).filter(x => x.id !== id) } as Partial<State>)
  say(t('Eliminato', 'Deleted'), { [key]: before } as Partial<State>)
}
export function Toast() {
  const x = useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f) }, () => toast)
  return (
    <div className="toast-area" role="status">
      {x && <div className="toast">{x.text}{x.undo && <button onClick={() => { if (typeof x.undo === 'function') x.undo(); else set(x.undo!); say(t('Ripristinato', 'Restored')) }}>{t('Annulla', 'Undo')}</button>}</div>}
    </div>
  )
}

/** Azione che parla con il gruppo: attesa ed errore accanto al modulo. */
export function useAct() {
  const [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const run = async (f: () => Promise<unknown>, ok?: string) => { setErr(''); setBusy(true); try { await f(); if (ok) say(ok); return true } catch (e) { setErr((e as Error).message); return false } finally { setBusy(false) } }
  return { busy, err, run }
}
/** Come sopra, per i tocchi rapidi: l'errore finisce nell'avviso in basso. */
export const quiet = (p: Promise<unknown>, ok?: string) => p.then(() => { if (ok) say(ok); return true }, e => { say((e as Error).message); return false })

export function Page({ title, lead, tone, icon, children }: { title: string; lead?: string; back?: string; tone?: string; icon?: string; children: ReactNode }) {
  const route = useRoute(), look = lookFor(route.split('/')[0]), c = tone ?? look?.color ?? INK
  useEffect(() => { document.title = `${title} · Passo` }, [title])
  useTone(c)
  return (
    <main className="page" id="main">
      <header className="mast"><div><h1>{title}</h1>{lead && <p>{lead}</p>}</div><Icon n={icon ?? look?.icon ?? 'grid'} s={420} /></header>
      <div className="content">{children}</div>
    </main>
  )
}
/** Colora testata e barra in alto con il colore della pagina. */
export const useTone = (c: string) => useLayoutEffect(() => { const r = document.documentElement.style; r.setProperty('--page', c); r.setProperty('--on-page', on(c)); document.querySelector('meta[name=theme-color]')?.setAttribute('content', c) }, [c])
/** Il registro delle sezioni si presenta qui, così Page trova colore e segno senza import circolari. */
let lookFor: (route: string) => { color: string; icon: string } | undefined = () => undefined
export const setLookFor = (f: typeof lookFor) => { lookFor = f }
export const worldOf = (): World => anySection(get().profile?.section ?? '')?.world ?? 'branco'
export const Money = ({ label, value, onChange, hint }: { label: string; value: number; onChange: (c: number) => void; hint?: string }) => {
  const show = (c: number) => c ? (c / 100).toLocaleString(locale(), { minimumFractionDigits: c % 100 ? 2 : 0, useGrouping: false }) : ''
  const [raw, setRaw] = useState(show(value))
  useEffect(() => { if ((toCents(raw) ?? 0) !== value) setRaw(show(value)) }, [value])
  return <Field label={label} hint={hint}><input inputMode="decimal" value={raw} placeholder="0" onChange={e => { setRaw(e.target.value); const c = toCents(e.target.value); if (c !== null && c >= 0) onChange(c); else if (!e.target.value) onChange(0) }} onBlur={() => setRaw(show(value))} /></Field>
}
export const saveFile = (name: string, body: string, type: string) => { const u = URL.createObjectURL(new Blob([body], { type })), a = document.createElement('a'); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000) }
export function Tabs<T extends string>({ value, onChange, items, label }: { value: T; onChange: (v: T) => void; items: [T, string][]; label: string }) {
  return (
    <div className="tabs" role="group" aria-label={label}>
      {items.map(([v, n]) => <button type="button" key={v} aria-pressed={v === value} onClick={() => onChange(v)}>{n}</button>)}
    </div>
  )
}
export const Field = ({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) => (
  <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>
)
export const Num = ({ label, value, onChange, min = 0, max = 99999, step = 1 }: { label: string; value: number; onChange: (n: number) => void; min?: number; max?: number; step?: number }) => {
  const [raw, setRaw] = useState(String(value))
  useEffect(() => { if (Number(raw) !== value) setRaw(String(value)) }, [value])
  return (
    <Field label={label}>
      <input type="number" inputMode="decimal" min={min} max={max} step={step} value={raw}
        onChange={e => { setRaw(e.target.value); const n = Number(e.target.value); if (e.target.value !== '' && n >= min && n <= max) onChange(n) }}
        onBlur={() => setRaw(String(value))} />
    </Field>
  )
}
/** Copia o passa a un'altra app, a seconda di che cosa sa fare il telefono. */
export const copy = async (text: string, ok = t('Copiato', 'Copied')) => { try { await navigator.clipboard.writeText(text); say(ok) } catch { say(t('Non riesco a copiare: seleziona il testo a mano.', 'I can’t copy: select the text by hand.')) } }
export const share = async (title: string, text: string) => { if (!navigator.share) return copy(text); try { await navigator.share({ title, text }) } catch (e) { if ((e as Error).name !== 'AbortError') void copy(text) } }
/** Con un indirizzo come #/soccorso/caldo la voce giusta si apre da sola. */
export const useOpen = () => { const id = useRoute().split('/')[1]; useEffect(() => { const el = id && document.getElementById('v-' + id); if (!el) return; if (el instanceof HTMLDetailsElement) el.open = true; setTimeout(() => el.scrollIntoView({ block: 'start' }), 60) }, [id]) }
export const Empty = ({ children }: { children: ReactNode }) => <p className="empty">{children}</p>
export const IconBtn = ({ n, label, onClick, disabled }: { n: string; label: string; onClick: () => void; disabled?: boolean }) => (
  <button type="button" className="icon-btn" aria-label={label} title={label} onClick={onClick} disabled={disabled}><Icon n={n} s={20} /></button>
)

export async function locate(): Promise<{ lat: number; lon: number }> {
  return new Promise((ok, no) => {
    if (!navigator.geolocation) return no(new Error('no geo'))
    navigator.geolocation.getCurrentPosition(p => ok({ lat: p.coords.latitude, lon: p.coords.longitude }), no, { enableHighAccuracy: true, timeout: 15000 })
  })
}
