import { useState, type CSSProperties } from 'react'
import { C, on } from '../art'
import { change, savePrefs, useCloud, type GEvent, type GroupData } from '../cloud'
import { anySection } from '../data/sections'
import { Icon } from '../icons'
import { SCOUT_DAYS, day, fromIcs, liturgy, monthGrid, pack, plus, toIcs, unpack } from '../logic'
import { fmtDate, get, l, locale, set, t, today, uid, useStore, type Ev, type L } from '../store'
import { Empty, Field, IconBtn, Num, Page, Tabs, drop, go, quiet, saveFile, say, useAct } from '../ui'

export const KINDS: Record<string, { name: L; color: string }> = {
  riunione: { name: ['Riunione', 'Meeting'], color: C.b }, uscita: { name: ['Uscita', 'Outing'], color: C.g }, campo: { name: ['Campo', 'Camp'], color: C.o }, coca: { name: ['Co.Ca.', 'Leaders'], color: C.k },
  messa: { name: ['Messa', 'Mass'], color: C.y }, servizio: { name: ['Servizio', 'Service'], color: C.r }, fondi: { name: ['Autofinanziamento', 'Fundraising'], color: C.p }, altro: { name: ['Altro', 'Other'], color: C.s },
}
const kindOf = (k: string) => KINDS[k] ?? KINDS.altro
export const paintKind = (k: string) => ({ '--c': kindOf(k).color, '--on': on(kindOf(k).color) }) as CSSProperties
export const isCatholic = () => ['agesci', 'sgdf', 'dpsg'].includes(get().profile?.assoc ?? '')
/** Un appuntamento personale resta sul dispositivo; uno del gruppo ha anche `section`. */
export type Item = Ev & Partial<Omit<GEvent, keyof Ev>>
export const useItems = (): Item[] => { const s = useStore(), { data } = useCloud(); return [...(data?.events ?? []), ...(s.prefs.personal || !data ? s.events : [])] }
export const upcoming = <T extends Ev>(e: T[]) => e.filter(x => (x.end ?? x.date) >= today()).sort((a, b) => (a.date + (a.time ?? '')).localeCompare(b.date + (b.time ?? '')))
export const when = (e: Omit<Ev, 'id'>) => { const f = (d: string) => day(d).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short' }); return f(e.date) + (e.time ? `, ${e.time}` : '') + (e.end ? ` → ${f(e.end)}` : '') }
export const sectionName = (id?: string) => id === '*' ? t('Tutto il gruppo', 'Whole group') : id ? l(anySection(id)?.name ?? ['', '']) : t('Solo mio', 'Only mine')

async function shareLink(events: Ev[]) {
  const url = `${location.origin}${location.pathname}#/invito/${pack(events)}`, title = events.length === 1 ? events[0].title : t('Il nostro calendario', 'Our calendar')
  try { if (navigator.share) await navigator.share({ title, url }); else { await navigator.clipboard.writeText(url); say(t('Collegamento copiato: incollalo dove vuoi', 'Link copied: paste it anywhere')) } } catch (e) { if ((e as Error).name !== 'AbortError') say(t('Non riesco a condividere. Usa «Esporta».', 'I can’t share. Use “Export”.')) }
}

/** Ci sono / Non ci sono: un tocco, e i capi lo vedono subito. */
export function Rsvp({ e }: { e: Item }) {
  if (!e.count) return null
  const mine = e.mine?.answer
  const set = (answer: 'si' | 'no') => quiet(change('PUT', `/events/${e.id}/rsvp`, { answer: mine === answer ? null : answer, note: e.mine?.note ?? '' }))
  return <div className="rsvp"><div className="pair" role="group" aria-label={t(`Presenza a ${e.title}`, `Attendance at ${e.title}`)}><button type="button" aria-pressed={mine === 'si'} onClick={() => set('si')}>{t('Ci sono', 'I’m in')}</button><button type="button" aria-pressed={mine === 'no'} onClick={() => set('no')}>{t('Non ci sono', 'Can’t come')}</button></div>
    <p>{t(`Presenti ${e.count.si}, assenti ${e.count.no}, da sentire ${e.count.wait}`, `${e.count.si} in, ${e.count.no} out, ${e.count.wait} to hear from`)}</p></div>
}

const WAY: Record<string, L> = { tutto: ['andata e ritorno', 'there and back'], andata: ['solo andata', 'there only'], ritorno: ['solo ritorno', 'back only'] }
/** Passaggi: li offrono gli adulti del gruppo, chi ne ha bisogno prende un posto. */
function Rides({ e }: { e: Item }) {
  const { data } = useCloud(), rides = e.rides ?? [], adult = data?.me.some(m => m.role !== 'membro'), [f, setF] = useState({ place: '', seats: 3, way: 'tutto' }), free = rides.reduce((a, r) => a + r.seats - r.used, 0), mine = rides.some(r => r.mine)
  if (!e.section || !['uscita', 'campo', 'servizio', 'altro', 'riunione'].includes(e.kind) || !rides.length && !adult) return null
  return <details><summary><b>{t('Passaggi in auto', 'Lifts by car')}</b><span>{rides.length ? free === 1 ? t('un posto libero', 'one free seat') : t(`${free} posti liberi`, `${free} free seats`) : t('nessuno ancora', 'none yet')}</span></summary><div className="evt-more">
    {rides.length > 0 && <ul className="rows">{rides.map(r => <li key={r.id}><b>{r.driver}<small>{l(WAY[r.way])}, {t('da', 'from')} {r.place}. {t(`Posti presi ${r.used} su ${r.seats}`, `${r.used} of ${r.seats} seats taken`)}{r.riders?.length ? ': ' + r.riders.join(', ') : ''}</small></b>{!r.mine && (r.in || r.used < r.seats) && <button className="btn ghost small-btn" onClick={() => quiet(change('PUT', '/rides/' + r.id, { on: !r.in }))}>{r.in ? t('Lascio il posto', 'Give up seat') : t('Prendo un posto', 'Take a seat')}</button>}{(r.mine || r.can) && <IconBtn n="x" label={t(`Togli il passaggio di ${r.driver}`, `Remove ${r.driver}’s lift`)} onClick={() => quiet(change('DELETE', '/rides/' + r.id))} />}</li>)}</ul>}
    {adult && !mine && <form className="inline" onSubmit={x => { x.preventDefault(); if (f.place.trim()) void quiet(change('POST', `/events/${e.id}/rides`, f)).then(ok => ok && setF({ ...f, place: '' })) }}><Field label={t('Offro un passaggio da', 'I can drive from')}><input value={f.place} maxLength={80} placeholder={t('Piazza della chiesa', 'Church square')} onChange={x => setF({ ...f, place: x.target.value })} /></Field><Num label={t('Posti', 'Seats')} min={1} max={8} value={f.seats} onChange={seats => setF({ ...f, seats })} /><Field label={t('Quando', 'When')}><select value={f.way} onChange={x => setF({ ...f, way: x.target.value })}>{Object.entries(WAY).map(([k, n]) => <option key={k} value={k}>{l(n)}</option>)}</select></Field><button className="btn ghost">{t('Offri', 'Offer')}</button></form>}
    <p className="small">{t('Scrivi un luogo pubblico, non un indirizzo di casa. I nomi di chi viaggia li vedono solo chi guida e i capi.', 'Write a public place, not a home address. Only the driver and leaders see who is travelling.')}</p></div></details>
}

export function EventBlock({ e, onEdit }: { e: Item; onEdit?: (e: Item) => void }) {
  const [sure, setSure] = useState(false), [thing, setThing] = useState(''), [note, setNote] = useState(e.mine?.note ?? '')
  const shared = !!e.section, can = shared ? !!e.can : true, d = day(e.date), more = shared && ((e.items?.length ?? 0) > 0 || can || e.mine?.answer === 'no')
  return <article className="evt" style={paintKind(e.kind)}>
    <time dateTime={e.date}><b>{d.getDate()}</b><span>{d.toLocaleDateString(locale(), { month: 'short' })}</span></time>
    <div className="evt-in"><header><div><h3>{e.title}</h3><p>{when(e)}{e.place && `, ${e.place}`}</p></div>
      <span className="acts">{!shared && <IconBtn n="share" label={t(`Condividi ${e.title}`, `Share ${e.title}`)} onClick={() => shareLink([e])} />}{can && onEdit && <IconBtn n="diary" label={t(`Modifica ${e.title}`, `Edit ${e.title}`)} onClick={() => onEdit(e)} />}{can && onEdit && <IconBtn n="x" label={t(`Elimina ${e.title}`, `Delete ${e.title}`)} onClick={() => shared ? setSure(true) : drop('events', e.id)} />}</span></header>
      <p className="evt-tags"><span>{l(kindOf(e.kind).name)}</span><span>{sectionName(e.section)}</span></p>
      {e.note && <p className="evt-note">{e.note}</p>}
      {sure && <div className="ask"><p>{t('Sparisce dal calendario di tutti, con le presenze.', 'It disappears from everyone’s calendar, with the answers.')}</p><div className="row"><button className="btn danger" onClick={() => quiet(change('DELETE', '/events/' + e.id))}>{t('Elimina per tutti', 'Delete for everyone')}</button><button className="btn ghost" onClick={() => setSure(false)}>{t('Tienilo', 'Keep it')}</button></div></div>}
      <Rsvp e={e} />
      <Rides e={e} />
      {more && <details><summary><b>{can ? t('Presenze e cosa serve', 'Attendance and what to bring') : t('Cosa serve', 'What to bring')}</b>{!!e.items?.length && <span>{t(`${e.items.filter(i => i.taken).length} su ${e.items.length} presi`, `${e.items.filter(i => i.taken).length} of ${e.items.length} taken`)}</span>}</summary><div className="evt-more">
        {e.mine?.answer === 'no' && <form className="inline" onSubmit={x => { x.preventDefault(); void quiet(change('PUT', `/events/${e.id}/rsvp`, { answer: 'no', note }), t('I capi lo vedono', 'Leaders can see it')) }}><Field label={t('Perché non vieni (lo leggono i capi)', 'Why you can’t come (leaders read it)')}><input value={note} maxLength={200} onChange={x => setNote(x.target.value)} /></Field><button className="btn ghost">{t('Salva', 'Save')}</button></form>}
        {!!e.items?.length && <ul className="rows">{e.items.map(i => <li key={i.id}><b>{i.text}</b><span>{i.taken ? i.mine ? t('ci pensi tu', 'you are on it') : i.taken : t('libero', 'free')}</span>{(!i.taken || i.mine) && <button className="btn ghost small-btn" onClick={() => quiet(change('PUT', '/items/' + i.id, { on: !i.mine }))}>{i.mine ? t('Lascio', 'Drop') : t('Lo porto io', 'I’ll bring it')}</button>}{can && <IconBtn n="x" label={t(`Togli ${i.text}`, `Remove ${i.text}`)} onClick={() => quiet(change('DELETE', '/items/' + i.id))} />}</li>)}</ul>}
        {can && <form className="inline" onSubmit={x => { x.preventDefault(); if (thing.trim()) void quiet(change('POST', `/events/${e.id}/items`, { text: thing.trim() })).then(ok => ok && setThing('')) }}><Field label={t('Serve anche', 'Also needed')}><input value={thing} maxLength={80} onChange={x => setThing(x.target.value)} placeholder={t('Tè per venti', 'Tea for twenty')} /></Field><button className="btn ghost">{t('Aggiungi', 'Add')}</button></form>}
        {e.answers && <dl className="roll"><div><dt>{t('Ci sono', 'In')} ({e.count!.si})</dt><dd>{e.answers.filter(a => a.answer === 'si').map(a => a.name).join(', ') || '–'}</dd></div><div><dt>{t('Non ci sono', 'Out')} ({e.count!.no})</dt><dd>{e.answers.filter(a => a.answer === 'no').map(a => a.name + (a.note ? ` (${a.note})` : '')).join(', ') || '–'}</dd></div><div><dt>{t('Da sentire', 'To hear from')} ({e.count!.wait})</dt><dd>{e.missing?.join(', ') || '–'}</dd></div></dl>}
      </div></details>}
    </div></article>
}

type Draft = { id?: string; from?: string; title: string; date: string; end: string; time: string; kind: string; place: string; note: string; weeks: number; items: string; section: string }
const blank = (date: string, section: string): Draft => ({ title: '', date, end: '', time: '', kind: 'riunione', place: '', note: '', weeks: 1, items: '', section })
/** Dove finisce, di solito, un nuovo appuntamento: nella branca in cui fai servizio. */
const homeOf = (d: GroupData | null) => d ? d.me.find(m => d.lead.includes(m.section))?.section ?? d.lead[0] ?? '' : ''

function EventForm({ start, onDone }: { start: Draft; onDone: (date?: string) => void }) {
  const { data } = useCloud(), [f, setF] = useState(start), { busy, err, run } = useAct(), lead = data?.lead ?? []
  const save = async () => {
    const base = { title: f.title.trim(), date: f.date, kind: f.kind, end: f.end && f.end > f.date ? f.end : undefined, time: f.time || undefined, place: f.place.trim() || undefined, note: f.note.trim() || undefined }
    if (!base.title) return
    if (f.section) {
      const done = await run(async () => {
        if (f.id && f.from) await change('PATCH', '/events/' + f.id, { ...base, section: f.section })
        else { await change('POST', `/groups/${data!.group.id}/events`, { ...base, section: f.section, weeks: f.weeks, items: f.items.split('\n') }); if (f.id) set(x => ({ events: x.events.filter(y => y.id !== f.id) })) }
      }, t(`Ora lo vede: ${sectionName(f.section)}`, `Now visible to: ${sectionName(f.section)}`))
      if (!done) return
    } else {
      set(x => ({ events: f.id ? x.events.map(y => y.id === f.id ? { ...base, id: f.id! } : y) : [...x.events, ...Array.from({ length: f.weeks }, (_, i) => ({ ...base, id: uid(), date: plus(base.date, 7 * i), end: base.end && plus(base.end, 7 * i) }))] }))
      say(t('In calendario', 'Added to the calendar'))
    }
    onDone(f.date)
  }
  return <form className="card form evt-form" onSubmit={e => { e.preventDefault(); void save() }}><h2>{f.id ? t('Modifica', 'Edit') : t('Nuovo appuntamento', 'New event')}</h2>
    {lead.length > 0 && <fieldset className="pick"><legend>{t('Chi lo vede', 'Who sees it')}</legend>{[...(f.from ? [] : ['']), ...lead].map(x => <label key={x || 'me'}><input type="radio" name="who" checked={f.section === x} onChange={() => setF({ ...f, section: x })} />{sectionName(x)}</label>)}</fieldset>}
    <div className="cols"><Field label={t('Titolo', 'Title')}><input autoFocus required maxLength={120} value={f.title} onChange={e => setF({ ...f, title: e.target.value })} /></Field><Field label={t('Tipo', 'Type')}><select value={f.kind} onChange={e => setF({ ...f, kind: e.target.value })}>{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{l(v.name)}</option>)}</select></Field><Field label={t('Giorno', 'Day')}><input type="date" required value={f.date} onChange={e => setF({ ...f, date: e.target.value })} /></Field><Field label={t('Ora, se serve', 'Time, if any')}><input type="time" value={f.time} onChange={e => setF({ ...f, time: e.target.value })} /></Field><Field label={t('Fino al, se dura più giorni', 'Until, if several days')}><input type="date" min={f.date} value={f.end} onChange={e => setF({ ...f, end: e.target.value })} /></Field><Field label={t('Dove', 'Where')}><input maxLength={160} value={f.place} onChange={e => setF({ ...f, place: e.target.value })} /></Field>{!f.id && <Num label={t('Ripeti per quante settimane', 'Repeat for how many weeks')} min={1} max={45} value={f.weeks} onChange={weeks => setF({ ...f, weeks })} />}</div>
    <div className="cols"><Field label={t('Note: a che ora si torna, chi chiamare', 'Notes: when you are back, who to call')}><textarea rows={3} maxLength={1000} value={f.note} onChange={e => setF({ ...f, note: e.target.value })} /></Field>{f.section && !f.from && <Field label={t('Cosa serve, una riga per cosa', 'What is needed, one per line')} hint={t('Chi viene può prendersi una riga.', 'Those coming can claim a line.')}><textarea rows={3} value={f.items} onChange={e => setF({ ...f, items: e.target.value })} /></Field>}</div>
    {err && <p className="err" role="alert">{err}</p>}
    <div className="row"><button className="btn" disabled={busy}>{f.section ? t('Pubblica', 'Publish') : t('Salva', 'Save')}</button><button type="button" className="btn ghost" onClick={() => onDone()}>{t('Lascia perdere', 'Cancel')}</button></div></form>
}

export function Calendar() {
  const s = useStore(), { user, data, memberships, online } = useCloud(), items = useItems()
  const now = new Date(), [ym, setYm] = useState<[number, number]>([now.getFullYear(), now.getMonth()]), [sel, setSel] = useState(today()), [f, setF] = useState<Draft | null>(null), [only, setOnly] = useState('')
  const move = (n: number) => { const d = new Date(ym[0], ym[1] + n, 1); setYm([d.getFullYear(), d.getMonth()]) }
  const cath = isCatholic(), lit = liturgy(sel), sections = [...new Set(items.map(e => e.section ?? 'me'))], shown = only && sections.includes(only) ? items.filter(e => (e.section ?? 'me') === only) : items
  const onDay = (d: string) => shown.filter(e => e.date <= d && (e.end ?? e.date) >= d).sort((a, b) => (a.time ?? '').localeCompare(b.time ?? '')), future = upcoming(shown)
  const names = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, (s.prefs.sunday ? 0 : 1) + i).toLocaleDateString(locale(), { weekday: 'short' }))
  const edit = (e: Item) => { setF({ ...blank(e.date, e.section ?? ''), id: e.id, from: e.section, title: e.title, end: e.end ?? '', time: e.time ?? '', kind: e.kind, place: e.place ?? '', note: e.note ?? '' }); scrollTo({ top: 0 }) }
  const wait = memberships.some(m => m.status === 'wait'), mode = s.prefs.calendar
  return <Page title={t('Calendario', 'Calendar')} lead={data ? t(`${data.group.name}, ${data.group.city}. Quello che cambia qui cambia per tutti.`, `${data.group.name}, ${data.group.city}. What changes here changes for everyone.`) : t('Riunioni, uscite, campi. In un gruppo lo vedono tutti.', 'Meetings, outings, camps. In a group, everyone sees it.')}>
    {!data && <section className="call blk" style={{ '--c': C.y, '--on': C.k } as CSSProperties}><div><h2>{wait ? t('La tua richiesta è in attesa', 'Your request is waiting') : t('Per ora lo vedi solo tu', 'Only you can see this for now')}</h2><p>{wait ? t('Quando un capo ti approva, qui compare il calendario della tua branca.', 'Once a leader approves you, your section’s calendar appears here.') : t('Entra nel tuo gruppo e trovi già le riunioni della branca.', 'Join your group and your section’s meetings are already here.')}</p></div>{!wait && <a className="btn" href={user ? '#/entra' : '#/registrati'}>{user ? t('Entra nel gruppo', 'Join a group') : t('Registrati', 'Sign up')}</a>}</section>}
    {data && !online && <p className="note-line" role="status">{t('Sei senza rete: vedi l’ultima copia.', 'You are offline: this is the latest copy.')}</p>}
    <div className="cal-bar"><button className="btn" onClick={() => { setF(blank(sel, homeOf(data))) }}><Icon n="plus" s={20} />{t('Aggiungi', 'Add')}</button><Tabs label={t('Vista', 'View')} value={mode} onChange={calendar => savePrefs({ calendar })} items={[['mese', t('Mese', 'Month')], ['elenco', t('Elenco', 'List')]]} />
      {sections.length > 1 && <Field label={t('Mostra', 'Show')}><select value={only} onChange={e => setOnly(e.target.value)}><option value="">{t('Tutti gli appuntamenti', 'All events')}</option>{sections.map(x => <option key={x} value={x}>{sectionName(x === 'me' ? undefined : x)}</option>)}</select></Field>}</div>
    {f && <EventForm key={f.id ?? 'new'} start={f} onDone={d => { setF(null); if (d) { setSel(d); setYm([Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1]) } }} />}
    {mode === 'mese' ? <div className="month">
      <section className="cal-box"><div className="cal-head"><h2 aria-live="polite">{new Date(ym[0], ym[1], 1).toLocaleDateString(locale(), { month: 'long' })} <span>{ym[0]}</span></h2><div><IconBtn n="back" label={t('Mese precedente', 'Previous month')} onClick={() => move(-1)} /><span className="flip"><IconBtn n="back" label={t('Mese successivo', 'Next month')} onClick={() => move(1)} /></span></div></div>
        <div className="cal"><div className="cal-names" aria-hidden="true">{names.map(n => <span key={n}>{n}</span>)}</div>{monthGrid(...ym, s.prefs.sunday).map(d => {
          const ev = onDay(d), li = cath ? liturgy(d) : null, out = Number(d.slice(5, 7)) !== ym[1] + 1
          return <button key={d} className={`cell ${out ? 'out' : ''} ${d === today() ? 'today' : ''}`} aria-pressed={d === sel} aria-label={`${fmtDate(d)}${ev.length ? ', ' + ev.map(e => e.title).join(', ') : ''}`} onClick={() => setSel(d)}><span className="num">{Number(d.slice(8))}</span>{li?.feast ? <i className={'lit ' + li.colour} /> : SCOUT_DAYS[d.slice(5)] && <i className="lit verde" />}<span className="bars-in">{ev.slice(0, 3).map(e => <em key={e.id} style={paintKind(e.kind)}>{e.title}</em>)}{ev.length > 3 && <small>+{ev.length - 3}</small>}</span></button>
        })}</div></section>
      <section className="cal-day" aria-live="polite"><h2>{day(sel).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' })}</h2>{cath && <p className="lit-line"><i className={'lit ' + lit.colour} />{l(lit.name)}, {t('anno', 'year')} {lit.cycle}</p>}{SCOUT_DAYS[sel.slice(5)] && <p className="lit-line"><Icon n="flag" s={18} />{l(SCOUT_DAYS[sel.slice(5)])}</p>}
        {onDay(sel).map(e => <EventBlock key={e.id} e={e} onEdit={edit} />)}{!onDay(sel).length && <Empty>{t('Niente in programma.', 'Nothing planned.')}</Empty>}</section></div>
      : <section className="evts">{future.slice(0, 60).map((e, i) => <div key={e.id}>{(i === 0 || future[i - 1].date.slice(0, 7) !== e.date.slice(0, 7)) && <h2 className="month-name">{day(e.date).toLocaleDateString(locale(), { month: 'long', year: 'numeric' })}</h2>}<EventBlock e={e} onEdit={edit} /></div>)}{!future.length && <Empty>{t('Nessun appuntamento in arrivo.', 'Nothing coming up.')}</Empty>}</section>}
    <details className="wide"><summary><b>{t('Porta il calendario altrove', 'Take the calendar elsewhere')}</b><span>Google, Apple, Outlook</span></summary><div className="evt-more"><p>{t('Il file .ics si apre con qualsiasi calendario. Il collegamento serve per chi non è nel gruppo: contiene una copia, non si aggiorna.', 'The .ics file opens in any calendar. The link is for people outside the group: it holds a copy and does not update.')}</p><div className="row"><button className="btn ghost" disabled={!shown.length} onClick={() => saveFile('passo-calendario.ics', toIcs(shown), 'text/calendar')}>{t('Esporta .ics', 'Export .ics')}</button><label className="btn ghost file">{t('Importa .ics', 'Import .ics')}<input type="file" accept=".ics,text/calendar" onChange={async e => { const x = e.target.files?.[0]; e.target.value = ''; if (!x) return; const n = fromIcs(await x.text()); const before = get().events; set({ events: merge(before, n) }); say(n.length ? t(`${n.length} appuntamenti letti`, `${n.length} events read`) : t('In questo file non ci sono appuntamenti', 'No events in this file'), { events: before }) }} /></label><button className="btn ghost" disabled={!future.length} onClick={() => shareLink(future.slice(0, 40))}><Icon n="share" s={20} />{t('Manda un collegamento', 'Send a link')}</button></div></div></details>
  </Page>
}
const same = (a: Omit<Ev, 'id'>, b: Omit<Ev, 'id'>) => a.date === b.date && a.title === b.title && (a.time ?? '') === (b.time ?? '')
const merge = (old: Ev[], add: Omit<Ev, 'id'>[]) => [...old, ...add.filter(x => !old.some(o => same(o, x))).map(x => ({ ...x, id: uid() }))]
export function Invite({ data }: { data: string }) {
  const s = useStore(), list = unpack(data), fresh = list?.filter(x => !s.events.some(o => same(o, x)))
  return <Page title={t('Ti hanno mandato un calendario', 'Someone sent you a calendar')}>{!list ? <Empty>{t('Questo collegamento è incompleto. Fattelo rimandare.', 'This link is incomplete. Ask for it again.')}</Empty> : <><div className="evts">{list.map((e, i) => <EventBlock key={i} e={{ ...e, id: String(i) }} />)}</div><div className="row">{fresh!.length ? <button className="btn big" onClick={() => { set({ events: merge(s.events, list) }); say(t('Aggiunti al tuo calendario', 'Added to your calendar')); go('calendario') }}>{fresh!.length === 1 ? t('Aggiungi al mio calendario', 'Add to my calendar') : t(`Aggiungi tutti e ${fresh!.length}`, `Add all ${fresh!.length}`)}</button> : <p>{t('Li hai già tutti in calendario.', 'You already have all of them.')}</p>}<a className="btn ghost" href="#/calendario">{t('Vai al calendario', 'Go to calendar')}</a></div></>}</Page>
}
