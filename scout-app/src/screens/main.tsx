import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { C, Scene, TONE, on } from '../art'
import { useBoards } from '../boards'
import { campOf, projOf } from '../cells'
import { useCloud } from '../cloud'
import { GAMES } from '../data/content'
import { TASKS } from '../data/camp'
import { anySection, assocOf, type Section, type World } from '../data/sections'
import { Launcher } from '../features'
import { Icon } from '../icons'
import { KNOTS } from '../knots'
import { hm, sunTimes } from '../lib'
import { SCOUT_DAYS, day, liturgy, plus } from '../logic'
import { enterSection, fmtDate, get, l, locale, set, stepText, t, today, uid, useStore, type State, type Step } from '../store'
import { Empty, Field, Page, drop, go, say, useTone } from '../ui'
import { Rsvp, isCatholic, paintKind, sectionName, upcoming, useItems, when } from './calendar'
import { NoticeBlock } from './group'
import { NewsList, homeSource, useNews } from './together'

export function download(s: State) {
  const a = document.createElement('a')
  const url = URL.createObjectURL(new Blob([JSON.stringify(s)], { type: 'application/json' }))
  a.href = url; a.download = `passo-${today()}.json`; a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const hello = (w: World, name: string) => ({
  branco: t(`Buona caccia, ${name}`, `Good hunting, ${name}`), reparto: t(`Sii pronto, ${name}`, `Be prepared, ${name}`),
  strada: t(`Buona strada, ${name}`, `Good road, ${name}`), coca: t(`Buon servizio, ${name}`, `Good service, ${name}`),
})[w]

const block = (c: string) => ({ '--c': c, '--on': on(c) }) as CSSProperties
export function Home({ world, section }: { world: World; section: Section }) {
  const s = useStore(), { user, data, memberships } = useCloud()
  const open = s.steps.filter(x => x.section === section.id && !x.doneAt)
  const now = new Date(), d = Math.floor(Date.now() / 86400000)
  const g = GAMES.filter(x => world === 'branco' ? x.age <= 8 : world === 'reparto' ? x.age <= 13 : x.age >= 9), game = g[d % g.length], knot = KNOTS[d % KNOTS.length]
  const sun = s.place && sunTimes(now, s.place.lat, s.place.lon), left = sun && Date.now() > sun.rise.getTime() ? (sun.set.getTime() - Date.now()) / 60000 : null
  const lit = isCatholic() ? liturgy(today()) : null, special = SCOUT_DAYS[today().slice(5)], camp = [s.camp, ...useBoards('campo').map(b => campOf(b.cells))].filter(c => c.start > today()).sort((a, b) => a.start.localeCompare(b.start))[0] ?? s.camp, toCamp = world === 'coca' && camp.start > today() ? Math.round((day(camp.start).getTime() - day(today()).getTime()) / 86400000) : 0, late = toCamp ? TASKS.filter(x => !camp.done.includes(x.id) && plus(camp.start, x.at) <= today()).length : 0, exam = s.exams.filter(e => e.date > today() && e.done < e.pages).sort((a, b) => a.date.localeCompare(b.date))[0], job = [...s.projects, ...useBoards('impresa').map(b => { const p = projOf(b.id, b.cells); return b.can ? p : { ...p, tasks: p.tasks.filter(x => x.mine) } })].flatMap(p => p.tasks.filter(x => !x.done && x.by).map(x => ({ p, x }))).sort((a, b) => a.x.by.localeCompare(b.x.by))[0], soon = upcoming(useItems()), next = soon[0], withNews = world !== 'branco', news = useNews(withNews ? homeSource() : '')
  const fresh = data?.notices.filter(n => !n.read).slice(0, 2) ?? [], pending = data?.people?.filter(p => p.status === 'wait').length ?? 0, c = TONE[world]
  const near = next && (next.date <= today() ? t('Oggi', 'Today') : next.date === plus(today(), 1) ? t('Domani', 'Tomorrow') : day(next.date).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' }))
  useTone(c)
  useEffect(() => { document.title = 'Passo' }, [])
  return (
    <main id="main" className="home">
      <section className="hero blk" style={block(c)}>
        <div className="hero-text"><p>{next ? <>{near}{next.time && `, ${next.time}`}{next.place && `, ${next.place}`}</> : <>{l(section.name)}{data && `, ${data.group.name}`}</>}</p><h1>{next ? next.title : hello(world, s.profile!.name)}</h1>
          {next ? <div className="hero-act"><Rsvp e={next} />{!next.section && <a className="btn" href="#/calendario">{t('Apri il calendario', 'Open calendar')}</a>}</div> : <a className="btn" href="#/calendario">{t('Aggiungi la prossima riunione', 'Add your next meeting')}</a>}</div>
        <Scene world={world} />
      </section>
      {!memberships.length && <section className="call blk" style={block(world === 'branco' ? C.b : C.y)}><div><h2>{user ? t('Manca solo il tuo gruppo', 'Only your group is missing') : t('Porta qui il tuo gruppo', 'Bring your group here')}</h2><p>{t('Calendario della branca, avvisi dei capi, presenze: con un codice li hai tutti.', 'Section calendar, leaders’ notices, attendance: one code gets you all of it.')}</p></div><div className="row">{user ? <a className="btn" href="#/entra">{t('Entra o crea il gruppo', 'Join or create a group')}</a> : <><a className="btn" href="#/registrati">{t('Registrati', 'Sign up')}</a><a className="btn ghost" href="#/accedi">{t('Accedi', 'Sign in')}</a></>}</div></section>}
      {memberships.length > 0 && !data && <section className="call blk" style={block(C.y)}><div><h2>{t('Aspetti il via libera', 'Waiting for the go-ahead')}</h2><p>{t(`Un capo di ${memberships[0].name} deve approvarti.`, `A leader of ${memberships[0].name} has to approve you.`)}</p></div><a className="btn" href="#/gruppo">{t('Vedi la richiesta', 'See request')}</a></section>}
      {pending > 0 && <section className="call blk" style={block(C.y)}><div><h2>{pending === 1 ? t('Una persona chiede di entrare', 'One person is asking to join') : t(`${pending} persone chiedono di entrare`, `${pending} people are asking to join`)}</h2></div><a className="btn" href="#/gruppo">{t('Guarda chi è', 'See who')}</a></section>}
      {toCamp > 0 && toCamp < 200 && <section className="call blk" style={block(late ? C.o : C.s)}><div><h2>{t(`${toCamp} giorni al campo`, `${toCamp} days to camp`)}</h2><p>{late === 1 ? t('Una cosa andava già fatta.', 'One thing was already due.') : late ? t(`${late} cose andavano già fatte.`, `${late} things were already due.`) : t('Siete in pari con le scadenze.', 'You are up to date.')}</p></div><a className="btn" href="#/campo">{t('Apri la lista', 'Open the list')}</a></section>}
      {fresh.length > 0 && <section className="home-notices">{fresh.map(n => <NoticeBlock key={n.id} n={n} />)}</section>}
      {soon.length > 1 && <section className="soon"><header><h2>{t('Poi', 'Coming next')}</h2><a className="link" href="#/calendario">{t('Tutto il calendario', 'Full calendar')}</a></header>
        <div className="soon-list">{soon.slice(1, 5).map(e => <a key={e.id} href="#/calendario" className="blk soon-item" style={paintKind(e.kind)}><b>{day(e.date).getDate()}</b><span>{day(e.date).toLocaleDateString(locale(), { month: 'long' })}</span><h3>{e.title}</h3><p>{when(e)}{e.section && `, ${sectionName(e.section)}`}</p></a>)}</div></section>}
      <Launcher world={world} />
      <div className="day">
        <section className="nextstep"><h2>{t('Il prossimo passo', 'Your next step')}</h2>
          {open[0] ? <><p>{stepText(open[0])}</p><div className="row"><button className="btn" onClick={() => finish(open[0])}><Icon n="check" s={20} />{t('Fatto', 'Done')}</button><a className="btn ghost" href="#/sentiero">{t('Tutto il sentiero', 'The whole path')}</a></div></>
            : <><p>{t('Hai chiuso tutti i passi di questa tappa.', 'You have finished every step of this stage.')}</p><a className="btn" href="#/sentiero">{t('Aggiungine uno tuo', 'Add one of your own')}</a></>}</section>
        <section className="try"><h2>{t('Oggi', 'Today')}</h2><p className="today-line">{now.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' })}{left !== null && left > 0 && <>, {t(`ancora ${hm(left)} di luce`, `${hm(left)} of light left`)}</>}</p>{lit && <p className="lit-line"><i className={'lit ' + lit.colour} />{l(lit.name)}</p>}{special && <p className="lit-line"><Icon n="flag" s={18} />{l(special)}</p>}
          <div className="lines">{exam && <a className="line-link" href="#/studio"><b>{exam.subject}</b><span>{t(`verifica il ${fmtDate(exam.date)}, mancano ${exam.pages - exam.done} pagine`, `test on ${fmtDate(exam.date)}, ${exam.pages - exam.done} pages left`)}</span></a>}{job && <a className="line-link" href="#/imprese"><b>{job.x.text}</b><span>{job.p.title}, {t(`entro il ${fmtDate(job.x.by)}`, `by ${fmtDate(job.x.by)}`)}{job.x.who && `, ${job.x.who}`}</span></a>}<a className="line-link" href={'#/giochi/' + game.id}><b>{l(game.name)}</b><span>{t(`gioco, ${game.min} minuti, da ${game.players} persone`, `game, ${game.min} minutes, ${game.players} people or more`)}</span></a><a className="line-link" href={'#/nodi/' + knot.id}><b>{l(knot.name)}</b><span>{l(knot.use)}</span></a></div></section>
      </div>
      {withNews && news.items.length > 0 && <section className="headlines"><div className="card-head"><h2>{t('Dalla tua associazione', 'From your association')}</h2><a className="link" href="#/notizie">{t('Tutte le notizie', 'All news')}</a></div><NewsList items={news.items.slice(0, 4)} /></section>}
    </main>
  )
}

const finish = (x: Step) => {
  const before = get().steps
  set({ steps: before.map(y => y.id === x.id ? { ...y, doneAt: today() } : y) })
  say(t('Un passo in più sul sentiero', 'One more step on the path'), { steps: before })
}

function StepRow({ x }: { x: Step }) {
  const [edit, setEdit] = useState(false)
  const patch = (p: Partial<Step>) => set(s => ({ steps: s.steps.map(y => y.id === x.id ? { ...y, ...p } : y) }))
  return (
    <li className={x.doneAt ? 'step done' : 'step'}>
      <button className="node" aria-pressed={!!x.doneAt} aria-label={t('Segna come fatto: ', 'Mark as done: ') + stepText(x)} onClick={() => x.doneAt ? patch({ doneAt: undefined }) : finish(x)}>{x.doneAt && <Icon n="check" s={22} />}</button>
      <div>
        <p className="step-text">{stepText(x)}</p>
        {x.doneAt && <small>{fmtDate(x.doneAt)}</small>}
        {edit ? <Field label={t('Che cosa è successo?', 'What happened?')}><textarea rows={3} autoFocus defaultValue={x.note} onBlur={e => { patch({ note: e.target.value.trim() || undefined }); setEdit(false) }} /></Field>
          : x.note ? <p className="note">{x.note}</p> : null}
        <div className="row tight">{!edit && <button className="link" onClick={() => setEdit(true)}>{x.note ? t('Modifica nota', 'Edit note') : t('Scrivi una nota', 'Write a note')}</button>}
          <button className="link" onClick={() => drop('steps', x.id)}>{t('Togli', 'Remove')}</button></div>
      </div>
    </li>
  )
}

export function Path() {
  const s = useStore()
  const { assoc, section, name } = s.profile!
  const list = assocOf(assoc).sections
  const here = list.findIndex(x => x.id === section)
  const older = s.passages.map(p => anySection(p.section)).filter((x): x is Section => !!x && !list.some(y => y.id === x.id))
  const [text, setText] = useState('')
  const [ask, setAsk] = useState(false)
  const [rite, setRite] = useState<{ from: Section; to: Section } | null>(null)
  const next = list[here + 1]
  const band = (x: Section, when: 'past' | 'now' | 'next') => {
    const steps = s.steps.filter(y => y.section === x.id), done = steps.filter(y => y.doneAt), at = s.passages.find(p => p.section === x.id)?.at
    return (
      <section key={x.id} className={'band blk ' + when} style={block(TONE[x.world])} aria-label={l(x.name)}>
        <header><h2>{l(x.name)}</h2><p>{when === 'next' ? t(`ti aspetta, ${x.ages} anni`, `still ahead, ages ${x.ages}`) : at ? t(`dal ${fmtDate(at)}`, `since ${fmtDate(at)}`) : t('prima di Passo', 'before Passo')}</p></header>
        {when === 'now' && <div className="band-body">
          <p className="small">{t('Questi passi sono spunti: cambiali con i tuoi capi e con chi cammina con te.', 'These steps are suggestions: change them with your leaders and those who walk with you.')}</p>
          <ol className="trail">{steps.map(y => <StepRow key={y.id} x={y} />)}</ol>
          <form className="inline" onSubmit={e => { e.preventDefault(); if (!text.trim()) return; set(z => ({ steps: [...z.steps, { id: uid(), section: x.id, text: text.trim() }] })); setText('') }}>
            <Field label={t('Un passo tuo', 'A step of your own')}><input value={text} maxLength={140} onChange={e => setText(e.target.value)} placeholder={t('Voglio riuscire a…', 'I want to…')} /></Field><button className="btn">{t('Aggiungi', 'Add')}</button>
          </form>
          {next && (ask ? <div className="ask"><p><b>{t(`Passi in ${l(next.name)}?`, `Move on to ${l(next.name)}?`)}</b> {t('I passi e i ricordi di questa tappa restano con te.', 'The steps and memories of this stage stay with you.')}</p>
            <div className="row"><button className="btn" onClick={() => { setRite({ from: x, to: next }); setAsk(false) }}>{t('Sì, è il momento', 'Yes, it is time')}</button><button className="btn ghost" onClick={() => setAsk(false)}>{t('Non ancora', 'Not yet')}</button></div></div>
            : <button className="btn ghost" onClick={() => setAsk(true)}>{t(`È il momento del passaggio in ${l(next.name)}`, `Time to move on to ${l(next.name)}`)}</button>)}
        </div>}
        {when === 'past' && done.length > 0 && <div className="band-body"><ul className="kept">{done.map(y => <li key={y.id}><Icon n="check" s={18} />{stepText(y)}</li>)}</ul></div>}
      </section>
    )
  }
  useTone(C.k)
  useEffect(() => { document.title = t('Sentiero', 'Path') + ' · Passo' }, [])
  return (
    <main id="main" className="path-page">
      <header className="mast"><div><h1>{t('Il tuo sentiero', 'Your path')}</h1><p>{t('Una tappa dopo l’altra. Le prossime ti aspettano, quelle fatte restano.', 'One stage after another. The next ones wait for you, the past ones stay.')}</p></div><Icon n="path" s={420} /></header>
      <div className="bands">{older.map(x => band(x, 'past'))}{list.map((x, i) => band(x, i < here ? 'past' : i === here ? 'now' : 'next'))}</div>
      <p className="forever">{t('E poi si continua a camminare, finché Dio vorrà.', 'And then we keep walking, as long as God wills.')}</p>
      {rite && <Rite {...rite} name={name} onEnd={() => { enterSection(name, assoc, rite.to.id); setRite(null); go('') }} onCancel={() => setRite(null)} />}
    </main>
  )
}

/** Il passaggio: il colore della nuova branca copre tutto lo schermo. */
function Rite({ from, to, name, onEnd, onCancel }: { from: Section; to: Section; name: string; onEnd: () => void; onCancel: () => void }) {
  const [moved, setMoved] = useState(false)
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal(); const x = setTimeout(() => setMoved(true), 1800); return () => clearTimeout(x) }, [])
  const side = (x: Section, late: boolean) => <div className={'rite-side blk' + (late ? moved ? ' in' : ' out' : '')} style={block(TONE[x.world])} aria-hidden={late !== moved}><div className="hero-text"><p>{late ? t('Il cammino continua', 'The path goes on') : t(`Saluti ${l(from.name)}`, `Farewell, ${l(from.name)}`)}</p><h1>{late ? l(to.name) : name}</h1>{late && moved && <button className="btn big" autoFocus onClick={onEnd}>{t('Entra', 'Enter')}</button>}</div><Scene world={x.world} /></div>
  return <dialog ref={ref} className="rite" onCancel={e => { e.preventDefault(); onCancel() }}>{side(from, false)}{side(to, true)}</dialog>
}

async function shrink(file: File): Promise<string> {
  const img = await createImageBitmap(file)
  const k = Math.min(1, 1280 / Math.max(img.width, img.height))
  const c = document.createElement('canvas')
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', 0.8)
}

export function Diary() {
  const s = useStore()
  const blank = { title: '', text: '', date: today(), photo: undefined as string | undefined }
  const [f, setF] = useState(blank)
  const [open, setOpen] = useState(false)
  const list = [...s.memories].sort((a, b) => b.date.localeCompare(a.date))
  return (
    <Page title={t('Diario', 'Journal')} lead={t('Quello che scrivi qui lo leggi solo tu, su questo dispositivo.', 'What you write here is only for you, on this device.')}>
      {!open ? <button className="btn" onClick={() => setOpen(true)}><Icon n="plus" s={20} />{t('Aggiungi un ricordo', 'Add a memory')}</button> :
        <form className="sheet" onSubmit={e => {
          e.preventDefault(); if (!f.title.trim() || !f.date) return
          set(x => ({ memories: [...x.memories, { ...f, title: f.title.trim(), text: f.text.trim(), id: uid(), section: x.profile!.section }] })); setF(blank); setOpen(false); say(t('Ricordo salvato', 'Memory saved'))
        }}>
          <div className="cols"><Field label={t('Titolo', 'Title')}><input required autoFocus maxLength={80} value={f.title} onChange={e => setF({ ...f, title: e.target.value })} /></Field>
            <Field label={t('Quando', 'When')}><input type="date" required value={f.date} onChange={e => setF({ ...f, date: e.target.value })} /></Field></div>
          <Field label={t('Racconta', 'Tell the story')}><textarea rows={5} value={f.text} onChange={e => setF({ ...f, text: e.target.value })} /></Field>
          <Field label={t('Una foto, se vuoi', 'A photo, if you like')} hint={t('Chiedi il permesso a chi si vede.', 'Ask permission from anyone in it.')}>
            <input type="file" accept="image/*" onChange={async e => { const file = e.target.files?.[0]; if (!file) return; try { const photo = await shrink(file); setF(x => ({ ...x, photo })) } catch { say(t('Non riesco ad aprire questa foto. Prova con un JPG.', 'I can’t open this photo. Try a JPG.')) } }} /></Field>
          {f.photo && <img className="preview" src={f.photo} alt={t('Anteprima della foto', 'Photo preview')} />}
          <div className="row"><button className="btn">{t('Salva ricordo', 'Save memory')}</button><button type="button" className="btn ghost" onClick={() => { setOpen(false); setF(blank) }}>{t('Lascia perdere', 'Cancel')}</button></div>
        </form>}
      {!list.length && !open && <Empty>{t('Il primo ricordo può essere piccolo: una battuta attorno al fuoco, il nome di una cima.', 'The first memory can be small: a joke by the fire, the name of a peak.')}</Empty>}
      <div className="memories">{list.map(m => {
        const sec = anySection(m.section)
        return <article key={m.id} style={block(TONE[sec?.world ?? 'branco'])}>{m.photo && <img src={m.photo} alt="" loading="lazy" />}<div><small>{fmtDate(m.date)}{sec && ` · ${l(sec.name)}`}</small><h2>{m.title}</h2>{m.text && <p>{m.text}</p>}<button className="link" onClick={() => drop('memories', m.id)}>{t('Elimina', 'Delete')}</button></div></article>
      })}</div>
    </Page>
  )
}

