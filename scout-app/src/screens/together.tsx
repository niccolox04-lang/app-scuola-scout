import { useEffect, useState, type CSSProperties } from 'react'
import { ACTIVITIES } from '../data/more'
import { anySection, assocOf } from '../data/sections'
import { Icon } from '../icons'
import { SOURCES, day, iso, parseFeed, plus, rotate } from '../logic'
import { get, l, locale, set, t, today, uid, useStore, type Group, type GroupKind, type L } from '../store'
import { Empty, Field, IconBtn, Num, Page, Tabs, drop, say, worldOf } from '../ui'

/* ---------- Notizie ---------- */
export function useNews(id: string) {
  const s = useStore(), hit = s.news[id]
  const [state, setState] = useState<'' | 'load' | 'fail'>('')
  const run = async () => {
    const src = SOURCES.find(x => x.id === id); if (!src) return
    setState('load')
    try { const r = await fetch('/api/news/' + id, { signal: AbortSignal.timeout(12000) }); if (!r.ok) throw 0; const items = parseFeed(await r.text(), src.site); if (!items.length) throw 0; set(x => ({ news: { ...x.news, [id]: { at: Date.now(), items } } })); setState('') } catch { setState('fail') }
  }
  useEffect(() => { setState(''); if (id && (!hit || Date.now() - hit.at > 1800000)) void run() }, [id])
  return { items: hit?.items ?? [], at: hit?.at, state, run }
}
export const homeSource = () => ({ agesci: 'agesci', cngei: 'cngei', sgdf: 'sgdf', dpsg: 'dpsg' })[get().profile?.assoc ?? ''] ?? 'agesci'
export const NewsList = ({ items }: { items: { title: string; link: string; date: string }[] }) => <ul className="news">{items.map(x => <li key={x.link}><a href={x.link} target="_blank" rel="noopener noreferrer"><time>{x.date && day(x.date).toLocaleDateString(locale(), { day: 'numeric', month: 'short' })}</time><b>{x.title}</b></a></li>)}</ul>
export function News() {
  const [id, setId] = useState(homeSource())
  const { items, at, state, run } = useNews(id), src = SOURCES.find(x => x.id === id)!
  return <Page title={t('Notizie', 'News')} lead={t('I titoli dai siti ufficiali. Per leggere si apre il sito di chi li ha scritti.', 'Headlines from official sites. Tap to read them where they were written.')}>
    <Tabs label={t('Fonte', 'Source')} value={id} onChange={setId} items={SOURCES.map(x => [x.id, x.name])} />
    <section className="card">{state === 'load' && !items.length && <p>{t('Cerco le ultime notizie…', 'Fetching the latest news…')}</p>}{state === 'fail' && <p className="alarm">{items.length ? t('Sei senza rete: queste sono le ultime che hai scaricato.', 'You are offline: these are the last ones downloaded.') : t('Non riesco a raggiungere il sito. Controlla la rete e riprova.', 'I can’t reach the site. Check your connection and try again.')}</p>}<NewsList items={items} />
      <div className="row"><button className="btn ghost" disabled={state === 'load'} onClick={run}>{state === 'load' ? t('Aggiorno…', 'Refreshing…') : t('Aggiorna', 'Refresh')}</button><a className="link" href={src.site} target="_blank" rel="noopener noreferrer">{t(`Vai al sito ${src.name}`, `Open ${src.name}`)}</a>{at && <small>{t('Aggiornate alle ', 'Updated at ')}{new Date(at).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })}</small>}</div></section>
    <section className="card"><h2>{t('Porte ufficiali AGESCI', 'Official AGESCI doors')}</h2><div className="lines">{([['https://buonacaccia.agesci.it/', 'Buona Caccia', t('Eventi e campi per ragazzi e capi', 'Events and camps')], ['https://buonastrada.agesci.it/', 'Buona Strada', t('Censimenti, solo per i capi', 'Census, leaders only')], ['https://www.agesci.it/', 'agesci.it', t('Documenti, branche, settori', 'Documents, sections, departments')]] as const).map(x => <a key={x[0]} className="line-link" href={x[0]} target="_blank" rel="noopener noreferrer"><b>{x[1]}</b><span>{x[2]}</span></a>)}</div></section>
  </Page>
}

/* ---------- Sestiglie, squadriglie, pattuglie ---------- */
const COLORS = ['#c62f26', '#e08a12', '#e8bd1c', '#2f7a45', '#1f5f9e', '#6a3f9f', '#8a5a34', '#2b2f36', '#8b939c', '#f1efe8']
const PRESET: Record<GroupKind, [L, string][]> = {
  sestiglia: [[['Bianchi', 'White'], '#f1efe8'], [['Grigi', 'Grey'], '#8b939c'], [['Neri', 'Black'], '#2b2f36'], [['Bruni', 'Brown'], '#8a5a34'], [['Rossi', 'Red'], '#c62f26'], [['Fulvi', 'Tawny'], '#e08a12']],
  squadriglia: [[['Aquile', 'Eagles'], '#1f5f9e'], [['Volpi', 'Foxes'], '#e08a12'], [['Pantere', 'Panthers'], '#2b2f36'], [['Castori', 'Beavers'], '#8a5a34'], [['Cervi', 'Stags'], '#2f7a45'], [['Falchi', 'Falcons'], '#c62f26'], [['Scoiattoli', 'Squirrels'], '#e8bd1c'], [['Rondini', 'Swallows'], '#6a3f9f']],
  pattuglia: [[['Logistica', 'Logistics'], '#8a5a34'], [['Cambusa', 'Kitchen'], '#c62f26'], [['Liturgia', 'Liturgy'], '#6a3f9f'], [['Comunicazione', 'Communication'], '#1f5f9e'], [['Autofinanziamento', 'Fundraising'], '#2f7a45'], [['Animazione', 'Entertainment'], '#e08a12']],
}
const ROLES: Record<GroupKind, L[]> = { sestiglia: [['Capo sestiglia', 'Sixer'], ['Secondo', 'Second']], squadriglia: [['Caposquadriglia', 'Patrol leader'], ['Vice', 'Assistant'], ['Cuciniere', 'Cook'], ['Magazziniere', 'Quartermaster'], ['Tesoriere', 'Treasurer'], ['Infermiere', 'First aider'], ['Segretario', 'Scribe'], ['Animatore', 'Entertainer'], ['Logista', 'Pioneer'], ['Liturgista', 'Liturgy']], pattuglia: [['Responsabile', 'Lead'], ['Referente Co.Ca.', 'Leaders’ contact']] }
export const kindName = (k: GroupKind, many = true) => ({ sestiglia: many ? t('Sestiglie', 'Sixes') : t('sestiglia', 'six'), squadriglia: many ? t('Squadriglie', 'Patrols') : t('squadriglia', 'patrol'), pattuglia: many ? t('Pattuglie', 'Teams') : t('pattuglia', 'team') })[k]
export const Pennant = ({ color, s = 44 }: { color: string; s?: number }) => <svg width={s} height={s} viewBox="0 0 44 44" aria-hidden="true" className="pennant"><path className="pole2" d="M7 3v39" /><path d="M8 5 41 15 8 27Z" style={{ fill: color }} /></svg>
export function Groups() {
  const s = useStore()
  const [kind, setKind] = useState<GroupKind>(({ branco: 'sestiglia', reparto: 'squadriglia', strada: 'pattuglia', coca: 'squadriglia' } as const)[worldOf()])
  const list = s.groups.filter(g => g.kind === kind)
  const add = (name: string, color: string) => set(x => ({ groups: [...x.groups, { id: uid(), kind, name, color, motto: '', members: [], tasks: [] }] }))
  const free = PRESET[kind].filter(p => !list.some(g => g.name === l(p[0])))
  return <Page title={kindName(kind)} lead={{ sestiglia: t('Colori, lupetti e chi li guida.', 'Colours, cubs and who leads them.'), squadriglia: t('Chi siamo, chi fa cosa, il nostro urlo.', 'Who we are, who does what, our yell.'), pattuglia: t('Un compito, qualche persona, una lista di cose da fare.', 'One task, a few people, a list of things to do.') }[kind]}>
    <Tabs label={t('Tipo di gruppo', 'Kind of group')} value={kind} onChange={setKind} items={(['sestiglia', 'squadriglia', 'pattuglia'] as GroupKind[]).map(k => [k, kindName(k)])} />
    <div className="group-grid">{list.map(g => <GroupCard key={g.id} g={g} />)}</div>
    <section className="card"><h2>{t(`Aggiungi una ${kindName(kind, false)}`, `Add a ${kindName(kind, false)}`)}</h2><div className="present">{free.map(p => <button key={p[1] + p[0][0]} onClick={() => add(l(p[0]), p[1])}><Pennant color={p[1]} s={24} />{l(p[0])}</button>)}<button onClick={() => add(t('Nuova', 'New'), COLORS[list.length % COLORS.length])}><Icon n="plus" s={18} />{t('Altro nome', 'Another name')}</button></div></section>
    {kind === 'squadriglia' && <a className="btn ghost" href="#/servizi"><Icon n="rota" s={20} />{t('Fai i turni dei servizi', 'Make the duty rota')}</a>}
  </Page>
}
function GroupCard({ g }: { g: Group }) {
  const [name, setName] = useState(''), [task, setTask] = useState('')
  const save = (p: Partial<Group>) => set(s => ({ groups: s.groups.map(x => x.id === g.id ? { ...x, ...p } : x) }))
  return <article className="card group" style={{ '--c': g.color } as CSSProperties}><header><Pennant color={g.color} /><input className="title-in" aria-label={t('Nome', 'Name')} value={g.name} maxLength={30} onChange={e => save({ name: e.target.value })} /><IconBtn n="x" label={t(`Elimina ${g.name}`, `Delete ${g.name}`)} onClick={() => drop('groups', g.id)} /></header>
    <div className="swatches" role="group" aria-label={t('Colore', 'Colour')}>{COLORS.map((c, i) => <button key={c} aria-label={t(`Colore ${i + 1}`, `Colour ${i + 1}`)} aria-pressed={c === g.color} style={{ background: c }} onClick={() => save({ color: c })} />)}</div>
    <Field label={g.kind === 'pattuglia' ? t('Obiettivo', 'Aim') : t('Motto o urlo', 'Motto or yell')}><input value={g.motto} maxLength={120} onChange={e => save({ motto: e.target.value })} /></Field>
    <ul className="rows">{g.members.map(m => <li key={m.id}><b>{m.name}</b><input list={'r-' + g.kind} aria-label={t(`Incarico di ${m.name}`, `Role of ${m.name}`)} placeholder={t('Incarico', 'Role')} value={m.role} onChange={e => save({ members: g.members.map(y => y.id === m.id ? { ...y, role: e.target.value } : y) })} /><IconBtn n="x" label={t(`Togli ${m.name}`, `Remove ${m.name}`)} onClick={() => save({ members: g.members.filter(y => y.id !== m.id) })} /></li>)}</ul><datalist id={'r-' + g.kind}>{ROLES[g.kind].map(r => <option key={r[0]} value={l(r)} />)}</datalist>
    <form className="inline" onSubmit={e => { e.preventDefault(); if (name.trim()) save({ members: [...g.members, { id: uid(), name: name.trim(), role: '' }] }); setName('') }}><Field label={t('Nuovo membro', 'New member')}><input value={name} maxLength={24} onChange={e => setName(e.target.value)} /></Field><button className="btn ghost">{t('Aggiungi', 'Add')}</button></form>
    {g.kind !== 'sestiglia' && <><ul className="todo">{g.tasks.map(k => <li key={k.id}><label className="check"><input type="checkbox" checked={k.done} onChange={() => save({ tasks: g.tasks.map(y => y.id === k.id ? { ...y, done: !y.done } : y) })} /><span>{k.text}</span></label><IconBtn n="x" label={t(`Togli ${k.text}`, `Remove ${k.text}`)} onClick={() => save({ tasks: g.tasks.filter(y => y.id !== k.id) })} /></li>)}</ul><form className="inline" onSubmit={e => { e.preventDefault(); if (task.trim()) save({ tasks: [...g.tasks, { id: uid(), text: task.trim(), done: false }] }); setTask('') }}><Field label={t('Da fare', 'To do')}><input value={task} maxLength={100} onChange={e => setTask(e.target.value)} /></Field><button className="btn ghost">{t('Aggiungi', 'Add')}</button></form></>}
  </article>
}

/* ---------- Servizi a turno ---------- */
export function Rota() {
  const s = useStore(), r = s.rota
  const jobs = r.jobs.length ? r.jobs : [t('Cucina', 'Cooking'), t('Acqua e lavaggio', 'Water and washing'), t('Legna e fuoco', 'Wood and fire'), t('Pulizia', 'Cleaning'), t('Alzabandiera e preghiera', 'Flag and prayer')]
  const [job, setJob] = useState('')
  const save = (p: Partial<typeof r>) => set(x => ({ rota: { ...x.rota, ...p } }))
  const groups = s.groups.filter(g => g.kind === r.kind), start = r.start || today(), plan = rotate(groups, jobs, r.days)
  return <Page title={t('Servizi a turno', 'Duty rota')} lead={t('Ogni giorno si cambia, così tocca a tutti la stessa cosa.', 'It changes every day, so everyone does everything.')}>
    <section className="card no-print"><Tabs label={t('Chi fa i turni', 'Who takes turns')} value={r.kind} onChange={kind => save({ kind })} items={(['squadriglia', 'sestiglia', 'pattuglia'] as GroupKind[]).map(k => [k, kindName(k)])} /><div className="cols"><Field label={t('Primo giorno', 'First day')}><input type="date" value={start} onChange={e => e.target.value && save({ start: e.target.value })} /></Field><Num label={t('Quanti giorni', 'How many days')} min={1} max={21} value={r.days} onChange={days => save({ days })} /></div>
      <div className="present">{jobs.map(j => <button key={j} aria-label={t(`Togli ${j}`, `Remove ${j}`)} onClick={() => jobs.length > 1 && save({ jobs: jobs.filter(x => x !== j) })}>{j}<Icon n="x" s={16} /></button>)}</div><form className="inline" onSubmit={e => { e.preventDefault(); const x = job.trim(); if (x && !jobs.includes(x)) save({ jobs: [...jobs, x] }); setJob('') }}><Field label={t('Altro servizio', 'Another duty')}><input value={job} maxLength={40} onChange={e => setJob(e.target.value)} /></Field><button className="btn ghost">{t('Aggiungi', 'Add')}</button></form></section>
    {!groups.length ? <Empty>{t(`Prima crea le ${kindName(r.kind).toLowerCase()}. `, `First create the ${kindName(r.kind).toLowerCase()}. `)}<a href="#/gruppi">{t('Vai ai gruppi', 'Go to groups')}</a></Empty> : <section className="card"><div className="scroll"><table className="shop rota"><thead><tr><th>{t('Giorno', 'Day')}</th>{jobs.map(j => <th key={j}>{j}</th>)}</tr></thead><tbody>{plan.map((row, d) => <tr key={d}><td><b>{day(plus(start, d)).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric' })}</b></td>{row.map((gs, i) => <td key={i}>{gs.length ? gs.map(g => <span key={g.id} className="tag"><i style={{ background: g.color }} />{g.name}</span>) : <span className="rest">{t('tutti', 'everyone')}</span>}</td>)}</tr>)}</tbody></table></div><button className="btn no-print" onClick={() => print()}>{t('Stampa e appendi', 'Print and hang up')}</button></section>}
  </Page>
}

/* ---------- Attività ---------- */
export function Activities() {
  const s = useStore(), stage = anySection(s.profile!.section)?.stage ?? 'scouts'
  const [all, setAll] = useState<'mie' | 'tutte'>('mie')
  const blank = { title: '', aim: '', how: '', kit: '', min: 90 }
  const [f, setF] = useState<typeof blank | null>(null)
  const list = ACTIVITIES.filter(a => all === 'tutte' || stage === 'leader' || a.stages.includes(stage))
  const put = (title: string, note: string) => { set(x => ({ events: [...x.events, { id: uid(), title, note, date: nextSat(), time: '15:30', kind: 'riunione' }] })); say(t(`${title}: in calendario per sabato`, `${title}: on the calendar for Saturday`)) }
  return <Page title={t('Attività', 'Activities')} lead={t('Schede pronte da usare e il quaderno delle vostre.', 'Ready-made sheets, plus a notebook for your own.')}>
    {stage !== 'leader' && <Tabs label={t('Quali', 'Which')} value={all} onChange={setAll} items={[['mie', l(anySection(s.profile!.section)!.name)], ['tutte', t('Tutte le branche', 'All sections')]]} />}
    <section className="card"><div className="card-head"><h2>{t('Le vostre', 'Yours')}</h2>{!f && <button className="btn" onClick={() => setF(blank)}><Icon n="plus" s={20} />{t('Scrivi un’attività', 'Write an activity')}</button>}</div>
      {f && <form className="form" onSubmit={e => { e.preventDefault(); if (!f.title.trim()) return; set(x => ({ acts: [...x.acts, { ...f, title: f.title.trim(), id: uid() }] })); setF(null) }}><div className="cols"><Field label={t('Titolo', 'Title')}><input required autoFocus maxLength={80} value={f.title} onChange={e => setF({ ...f, title: e.target.value })} /></Field><Num label={t('Minuti', 'Minutes')} min={5} max={1440} value={f.min} onChange={min => setF({ ...f, min })} /></div><Field label={t('Obiettivo: che cosa deve cambiare nei ragazzi', 'Aim: what should change in the young people')}><input value={f.aim} onChange={e => setF({ ...f, aim: e.target.value })} /></Field><Field label={t('Come si svolge', 'How it runs')}><textarea rows={4} value={f.how} onChange={e => setF({ ...f, how: e.target.value })} /></Field><Field label={t('Materiale', 'Kit')}><input value={f.kit} onChange={e => setF({ ...f, kit: e.target.value })} /></Field><div className="row"><button className="btn">{t('Salva', 'Save')}</button><button type="button" className="btn ghost" onClick={() => setF(null)}>{t('Lascia perdere', 'Cancel')}</button></div></form>}
      {!s.acts.length && !f && <Empty>{t('Quando un’attività riesce bene, scrivila: l’anno prossimo ti ringrazierai.', 'When an activity goes well, write it down: next year you will thank yourself.')}</Empty>}<div className="lines">{s.acts.map(a => <Sheet key={a.id} {...a} put={put} del={() => drop('acts', a.id)} />)}</div></section>
    <section className="card"><h2>{t('Pronte da usare', 'Ready to use')}</h2><div className="lines">{list.map(a => <Sheet key={a.id} title={l(a.title)} aim={l(a.aim)} how={l(a.how)} kit={l(a.kit)} min={a.min} put={put} />)}</div></section>
  </Page>
}
const nextSat = () => { const n = new Date(); return plus(iso(n), (6 - n.getDay() + 7) % 7 || 7) }
const Sheet = ({ title, aim, how, kit, min, put, del }: { title: string; aim: string; how: string; kit: string; min: number; put: (t: string, n: string) => void; del?: () => void }) => <details><summary><b>{title}</b><span>{min} min</span></summary>{aim && <p><b>{t('Obiettivo: ', 'Aim: ')}</b>{aim}</p>}{how && <p>{how}</p>}{kit && <p><b>{t('Materiale: ', 'Kit: ')}</b>{kit}</p>}<div className="row"><button className="btn ghost" onClick={() => put(title, kit)}><Icon n="calendar" s={20} />{t('Metti in calendario', 'Add to calendar')}</button>{del && <button className="link" onClick={del}>{t('Elimina', 'Delete')}</button>}</div></details>
