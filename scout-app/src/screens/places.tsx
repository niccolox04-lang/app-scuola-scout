import { useEffect, useState } from 'react'
import { GAMES, PREY } from '../data/content'
import { Icon, THINGS } from '../icons'
import { addMinutes, hm, walkMinutes } from '../lib'
import { fmtDate, l, locale, set, t, today, uid, useStore, type Meeting } from '../store'
import { Empty, Field, IconBtn, Num, Page, Tabs, drop, say } from '../ui'

/* ---------- Branco ---------- */
export function PreyList() {
  const s = useStore()
  const n = PREY.filter(p => s.prey[p.id]).length
  return <><p className="lead">{n === PREY.length ? t('Le hai trovate tutte. Ottimo fiuto!', 'You found them all. Great nose!') : t(`Ne hai trovate ${n} su ${PREY.length}. Tocca quelle che scopri.`, `You found ${n} of ${PREY.length}. Tap the ones you discover.`)}</p>
    <div className="prey">{PREY.map(p => <button key={p.id} aria-pressed={!!s.prey[p.id]} onClick={() => set(x => { const prey = { ...x.prey }; if (prey[p.id]) delete prey[p.id]; else prey[p.id] = today(); return { prey } })}><Icon n="paw" s={44} /><b>{l(p.text)}</b><span>{l(p.hint)}</span></button>)}</div></>
}
const shuffle = <T,>(a: T[]) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1));[b[i], b[j]] = [b[j], b[i]] } return b }
export function Kim() {
  const [size, setSize] = useState(5)
  const [phase, setPhase] = useState<'idle' | 'look' | 'guess' | 'end'>('idle')
  const [items, setItems] = useState(THINGS.slice(0, 5))
  const [gone, setGone] = useState(THINGS[0])
  const [picked, setPicked] = useState('')
  const [sec, setSec] = useState(0)
  const start = (n = size) => { const x = shuffle(THINGS).slice(0, n); setSize(n); setItems(x); setGone(x[Math.floor(Math.random() * n)]); setPicked(''); setSec(5 + n); setPhase('look') }
  useEffect(() => {
    if (phase !== 'look') return
    if (sec <= 0) { setItems(x => shuffle(x)); setPhase('guess'); return }
    const i = setTimeout(() => setSec(sec - 1), 1000); return () => clearTimeout(i)
  }, [phase, sec])
  const right = picked === gone.id
  return (
    <div className="kim">
      <p className="lead" aria-live="polite">{phase === 'idle' ? t('Guarda bene gli oggetti. Poi uno sparisce: quale?', 'Look hard at the objects. Then one vanishes: which?') : phase === 'look' ? t('Guardali bene…', 'Look carefully…') : phase === 'guess' ? t('Quale manca?', 'Which one is missing?') : right ? t(`Sì, mancava: ${gone.name[0]}!`, `Yes, the ${gone.name[1]} was missing!`) : t(`Mancava: ${gone.name[0]}. Riprova!`, `It was the ${gone.name[1]}. Try again!`)}</p>
      {phase !== 'idle' && <div className="cloth">{(phase === 'look' ? items : items.filter(x => phase === 'end' || x.id !== gone.id)).map(x => <figure key={x.id} className={phase === 'end' && x.id === gone.id ? 'found' : ''}><svg viewBox="0 0 48 48" role="img" aria-label={l(x.name)}>{x.art}</svg></figure>)}</div>}
      {phase === 'look' && <div className="row"><b className="count">{sec}</b><button className="btn" onClick={() => setSec(0)}>{t('Sono pronto', 'I’m ready')}</button></div>}
      {phase === 'guess' && <div className="row">{[...items].sort((a, b) => a.id.localeCompare(b.id)).map(x => <button key={x.id} className="btn ghost" onClick={() => { setPicked(x.id); setPhase('end') }}>{l(x.name)}</button>)}</div>}
      {(phase === 'idle' || phase === 'end') && <button className="btn big" onClick={() => start(phase === 'end' && right ? Math.min(size + 1, THINGS.length) : size)}>{phase === 'idle' ? t('Gioca', 'Play') : right ? t('Ancora, uno in più', 'Again, one more') : t('Riprova', 'Try again')}</button>}
    </div>
  )
}

/* ---------- Strada ---------- */
export function Road() {
  const s = useStore()
  const [tab, setTab] = useState<'route' | 'servizio' | 'punto'>('route')
  const [leg, setLeg] = useState({ name: '', km: 10, up: 400, down: 400 })
  const [srv, setSrv] = useState({ what: '', hours: 2, date: today() })
  const [pt, setPt] = useState({ a: '', b: '', c: '' })
  const sum = s.legs.reduce((a, x) => ({ km: a.km + x.km, up: a.up + x.up, min: a.min + walkMinutes(x) }), { km: 0, up: 0, min: 0 })
  const hours = s.service.reduce((a, x) => a + x.hours, 0)
  const ask = [t('Che cosa mi ha fatto crescere ultimamente?', 'What has helped me grow lately?'), t('Che cosa mi pesa nello zaino?', 'What weighs me down?'), t('Qual è il prossimo passo concreto?', 'What is my next concrete step?')]
  return (
    <Page title={t('La strada', 'The road')}>
      <Tabs label={t('Sulla strada', 'On the road')} value={tab} onChange={setTab} items={[['route', 'Route'], ['servizio', t('Servizio', 'Service')], ['punto', t('Punto della strada', 'Taking stock')]]} />
      {tab === 'route' && <>
        {s.legs.length > 0 && <p className="totals"><b>{sum.km.toLocaleString(locale(), { maximumFractionDigits: 1 })} km</b><b>+{sum.up} m</b><b>{hm(sum.min)} {t('di cammino', 'walking')}</b></p>}
        <ol className="rows">{s.legs.map((x, i) => <li key={x.id}><b>{i + 1}. {x.name}</b><span>{x.km} km, +{x.up} / −{x.down} m</span><strong>{hm(walkMinutes(x))}</strong><IconBtn n="x" label={t(`Togli ${x.name}`, `Remove ${x.name}`)} onClick={() => drop('legs', x.id)} /></li>)}</ol>
        <form className="sheet" onSubmit={e => { e.preventDefault(); set(y => ({ legs: [...y.legs, { ...leg, name: leg.name.trim() || t(`Tappa ${y.legs.length + 1}`, `Stage ${y.legs.length + 1}`), id: uid() }] })); setLeg({ ...leg, name: '' }) }}>
          <Field label={t('Nuova tappa', 'New stage')}><input value={leg.name} maxLength={60} placeholder={t('Dal rifugio al lago', 'From the hut to the lake')} onChange={e => setLeg({ ...leg, name: e.target.value })} /></Field>
          <div className="cols"><Num label="km" step={0.1} max={80} value={leg.km} onChange={km => setLeg({ ...leg, km })} /><Num label={t('Salita, m', 'Climb, m')} max={4000} value={leg.up} onChange={up => setLeg({ ...leg, up })} /><Num label={t('Discesa, m', 'Descent, m')} max={4000} value={leg.down} onChange={down => setLeg({ ...leg, down })} /></div>
          <p>{t('Tempo stimato: ', 'Estimated time: ')}<b>{hm(walkMinutes(leg))}</b></p><button className="btn">{t('Aggiungi tappa', 'Add stage')}</button></form>
        <p className="small">{t('Stima a 4 km/h, 300 m/h in salita e 500 m/h in discesa, senza soste. Con gruppi carichi o principianti aggiungi almeno un terzo.', 'Based on 4 km/h, 300 m/h up and 500 m/h down, without breaks. Add at least a third for loaded or inexperienced groups.')}</p></>}
      {tab === 'servizio' && <>
        {hours > 0 && <p className="totals"><b>{hours.toLocaleString(locale())} {t('ore donate', 'hours given')}</b></p>}
        {!hours && <Empty>{t('Segna qui il servizio che fai. Non per contare: per ricordare chi hai incontrato.', 'Note your service here. Not to keep score: to remember who you met.')}</Empty>}
        <form className="sheet" onSubmit={e => { e.preventDefault(); if (!srv.what.trim()) return; set(y => ({ service: [...y.service, { ...srv, what: srv.what.trim(), id: uid() }] })); setSrv({ ...srv, what: '' }) }}>
          <Field label={t('Che cosa hai fatto, e per chi', 'What you did, and for whom')}><input required value={srv.what} maxLength={140} onChange={e => setSrv({ ...srv, what: e.target.value })} /></Field>
          <div className="cols"><Field label={t('Quando', 'When')}><input type="date" required value={srv.date} onChange={e => setSrv({ ...srv, date: e.target.value })} /></Field><Num label={t('Ore', 'Hours')} step={0.5} min={0.5} max={500} value={srv.hours} onChange={h => setSrv({ ...srv, hours: h })} /></div><button className="btn">{t('Segna servizio', 'Log service')}</button></form>
        <ul className="rows">{[...s.service].sort((a, b) => b.date.localeCompare(a.date)).map(x => <li key={x.id}><b>{x.what}</b><span>{fmtDate(x.date)}</span><strong>{x.hours} h</strong><IconBtn n="x" label={t('Elimina', 'Delete')} onClick={() => drop('service', x.id)} /></li>)}</ul></>}
      {tab === 'punto' && <>
        <form className="sheet" onSubmit={e => { e.preventDefault(); if (!(pt.a + pt.b + pt.c).trim()) return; set(y => ({ points: [...y.points, { ...pt, id: uid(), date: today() }] })); setPt({ a: '', b: '', c: '' }); say(t('Punto salvato, solo per te', 'Saved, for you only')) }}>
          {(['a', 'b', 'c'] as const).map((k, i) => <Field key={k} label={ask[i]}><textarea rows={3} value={pt[k]} onChange={e => setPt({ ...pt, [k]: e.target.value })} /></Field>)}<button className="btn">{t('Salva il punto', 'Save')}</button></form>
        {[...s.points].reverse().map(x => <article key={x.id} className="point"><h2>{fmtDate(x.date)}</h2>{(['a', 'b', 'c'] as const).map((k, i) => x[k] && <div key={k}><small>{ask[i]}</small><p>{x[k]}</p></div>)}<button className="link" onClick={() => drop('points', x.id)}>{t('Elimina', 'Delete')}</button></article>)}</>}
    </Page>
  )
}

/* ---------- Co.Ca. ---------- */
export function Unit() {
  const s = useStore()
  const [tab, setTab] = useState<'riunioni' | 'ragazzi'>('riunioni')
  const [open, setOpen] = useState('')
  const [name, setName] = useState('')
  const m = s.meetings.find(x => x.id === open)
  const list = [...s.meetings].sort((a, b) => b.date.localeCompare(a.date))
  const add = () => { const id = uid(); set(x => ({ meetings: [...x.meetings, { id, date: today(), title: t('Riunione', 'Meeting'), start: '15:30', present: [], blocks: [{ id: uid(), text: t('Accoglienza e cerchio di apertura', 'Welcome and opening circle'), min: 15 }, { id: uid(), text: t('Attività centrale', 'Main activity'), min: 60 }, { id: uid(), text: t('Preghiera o riflessione, saluti', 'Reflection and goodbyes'), min: 15 }] }] })); setOpen(id) }
  if (m) return <Plan m={m} back={() => setOpen('')} />
  return (
    <Page title={t('Riunioni e ragazzi', 'Meetings and people')}>
      <Tabs label={t('Unità', 'Unit')} value={tab} onChange={setTab} items={[['riunioni', t('Riunioni', 'Meetings')], ['ragazzi', t('Ragazzi', 'Young people')]]} />
      {tab === 'riunioni' ? <><button className="btn" onClick={add}><Icon n="plus" s={20} />{t('Prepara una riunione', 'Plan a meeting')}</button>
        {!list.length && <Empty>{t('Ti preparo una scaletta di base con gli orari già calcolati, poi la cambi come vuoi.', 'You get a basic outline with times worked out, then change it as you like.')}</Empty>}
        <ul className="rows">{list.map(x => <li key={x.id}><button className="row-open" onClick={() => setOpen(x.id)}><b>{x.title}</b><span>{fmtDate(x.date)}</span></button><strong>{x.present.length}/{s.roster.length}</strong><IconBtn n="x" label={t(`Elimina ${x.title}`, `Delete ${x.title}`)} onClick={() => drop('meetings', x.id)} /></li>)}</ul></>
        : <><p className="small">{t('Scrivi solo nomi brevi. Dati sanitari, contatti e documenti restano fuori da Passo.', 'Use short names only. Keep health data, contacts and documents out of Passo.')}</p>
          <form className="inline" onSubmit={e => { e.preventDefault(); if (name.trim()) set(x => ({ roster: [...x.roster, { id: uid(), name: name.trim() }] })); setName('') }}><Field label={t('Nome', 'Name')}><input value={name} maxLength={24} onChange={e => setName(e.target.value)} /></Field><button className="btn">{t('Aggiungi', 'Add')}</button></form>
          <ul className="rows">{s.roster.map(r => { const c = s.meetings.filter(x => x.present.includes(r.id)).length; return <li key={r.id}><b>{r.name}</b><span>{s.meetings.length ? t(`${c} presenze su ${s.meetings.length}`, `present ${c} of ${s.meetings.length}`) : ''}</span><IconBtn n="x" label={t(`Togli ${r.name}`, `Remove ${r.name}`)} onClick={() => drop('roster', r.id)} /></li> })}</ul></>}
    </Page>
  )
}
function Plan({ m, back }: { m: Meeting; back: () => void }) {
  const s = useStore()
  const [text, setText] = useState('')
  const save = (p: Partial<Meeting>) => set(x => ({ meetings: x.meetings.map(y => y.id === m.id ? { ...y, ...p } : y) }))
  const move = (i: number, d: number) => { const b = [...m.blocks];[b[i], b[i + d]] = [b[i + d], b[i]]; save({ blocks: b }) }
  const total = m.blocks.reduce((a, b) => a + b.min, 0)
  let at = 0
  return (
    <Page title={m.title || t('Riunione', 'Meeting')} lead={t(`Dalle ${m.start} alle ${addMinutes(m.start, total)}, ${hm(total)}`, `${m.start} to ${addMinutes(m.start, total)}, ${hm(total)}`)}>
      <div className="row no-print"><button className="btn ghost" onClick={back}><Icon n="back" s={20} />{t('Tutte le riunioni', 'All meetings')}</button><button className="btn ghost" onClick={() => print()}>{t('Stampa', 'Print')}</button></div>
      <div className="cols no-print"><Field label={t('Titolo', 'Title')}><input value={m.title} maxLength={60} onChange={e => save({ title: e.target.value })} /></Field><Field label={t('Data', 'Date')}><input type="date" value={m.date} onChange={e => e.target.value && save({ date: e.target.value })} /></Field><Field label={t('Inizio', 'Start')}><input type="time" value={m.start} onChange={e => e.target.value && save({ start: e.target.value })} /></Field></div>
      <ol className="schedule">{m.blocks.map((b, i) => { const time = addMinutes(m.start, at); at += b.min; return <li key={b.id}><time>{time}</time><input aria-label={t('Attività', 'Activity')} value={b.text} onChange={e => save({ blocks: m.blocks.map(y => y.id === b.id ? { ...y, text: e.target.value } : y) })} />
        <span className="mins"><input type="number" min={1} max={600} aria-label={t('Minuti', 'Minutes')} value={b.min || ''} onChange={e => save({ blocks: m.blocks.map(y => y.id === b.id ? { ...y, min: Math.max(0, Math.min(600, Math.round(Number(e.target.value)))) } : y) })} />min</span>
        <span className="no-print"><IconBtn n="up" label={t('Sposta su', 'Move up')} disabled={!i} onClick={() => move(i, -1)} /><IconBtn n="down" label={t('Sposta giù', 'Move down')} disabled={i === m.blocks.length - 1} onClick={() => move(i, 1)} /><IconBtn n="x" label={t('Togli', 'Remove')} onClick={() => save({ blocks: m.blocks.filter(y => y.id !== b.id) })} /></span></li> })}</ol>
      <div className="cols no-print"><form className="inline" onSubmit={e => { e.preventDefault(); if (text.trim()) save({ blocks: [...m.blocks, { id: uid(), text: text.trim(), min: 15 }] }); setText('') }}><Field label={t('Aggiungi un momento', 'Add a slot')}><input value={text} onChange={e => setText(e.target.value)} /></Field><button className="btn">{t('Aggiungi', 'Add')}</button></form>
        <Field label={t('Oppure pesca un gioco', 'Or pick a game')}><select value="" onChange={e => { const g = GAMES.find(x => x.id === e.target.value); if (g) save({ blocks: [...m.blocks, { id: uid(), text: l(g.name), min: g.min }] }) }}><option value="">{t('Scegli…', 'Choose…')}</option>{GAMES.map(g => <option key={g.id} value={g.id}>{l(g.name)} ({g.min} min, {g.age}+)</option>)}</select></Field></div>
      <section className="block"><h2>{t('Presenze', 'Register')}</h2>{!s.roster.length ? <Empty>{t('Prima aggiungi i nomi nella scheda Ragazzi.', 'First add names in the Young people tab.')}</Empty> : <div className="present">{s.roster.map(r => <button key={r.id} aria-pressed={m.present.includes(r.id)} onClick={() => save({ present: m.present.includes(r.id) ? m.present.filter(y => y !== r.id) : [...m.present, r.id] })}>{m.present.includes(r.id) && <Icon n="check" s={18} />}{r.name}</button>)}</div>}</section>
    </Page>
  )
}
