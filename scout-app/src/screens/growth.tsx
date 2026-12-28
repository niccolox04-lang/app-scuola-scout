import { useEffect, useState } from 'react'
import { SONGS, PREY } from '../data/content'
import { CHAPTERS, MORE_SONGS, SPECIALTIES } from '../data/more'
import { Icon, Patch } from '../icons'
import { chord, parseLine } from '../lib'
import { fmtDate, l, locale, set, t, today, uid, useStore } from '../store'
import { Empty, Field, IconBtn, Page, Tabs, drop, say, useRoute } from '../ui'
import { Pennant } from './together'
import { Kim, PreyList } from './places'

/* ---------- Libro di caccia ---------- */
export function Hunt() {
  const s = useStore()
  const [tab, setTab] = useState<'io' | 'giungla' | 'prede' | 'kim'>('io')
  const six = s.groups.find(g => g.kind === 'sestiglia' && g.members.some(m => m.name.toLowerCase() === s.profile!.name.toLowerCase())), entry = s.passages[0]
  const save = (p: Partial<typeof s.hunt>) => set(x => ({ hunt: { ...x.hunt, ...p } }))
  return <Page title={t('Libro di caccia', 'Hunting book')} lead={t('Le tue prede, le tue parole, la tua giungla.', 'Your finds, your words, your jungle.')}>
    <Tabs label={t('Capitoli', 'Chapters')} value={tab} onChange={setTab} items={[['io', t('Le mie impronte', 'My tracks')], ['giungla', t('Il libro della giungla', 'The jungle book')], ['prede', t('Prede', 'Finds')], ['kim', t('Gioco di Kim', 'Kim’s game')]]} />
    {tab === 'io' && <div className="split"><section className="passport"><Icon n="paw" s={72} /><h2>{s.profile!.name}</h2>{six && <p><Pennant color={six.color} s={28} />{t('Sestiglia', 'Six')}: {six.name}</p>}{entry && <p>{t('In cammino dal ', 'Walking since ')}{fmtDate(entry.at)}</p>}{s.hunt.promise && <p>{t('Promessa: ', 'Promise: ')}{fmtDate(s.hunt.promise)}</p>}<div className="tracks">{[[Object.keys(s.prey).filter(k => PREY.some(p => p.id === k)).length, t('prede', 'finds')], [s.hunt.read.length, t('racconti', 'stories')], [s.memories.length, t('ricordi', 'memories')]].map(([n, k]) => <span key={k}><b>{n}</b>{k}</span>)}</div></section>
      <section className="card form"><Field label={t('Il giorno della mia Promessa', 'The day of my Promise')}><input type="date" max={today()} value={s.hunt.promise} onChange={e => save({ promise: e.target.value })} /></Field><Field label={t('Le parole che voglio ricordare', 'The words I want to remember')} hint={t('La Legge, la Promessa, una parola maestra: scrivile tu.', 'The Law, the Promise, a master word: write them yourself.')}><textarea rows={7} value={s.hunt.words} onChange={e => save({ words: e.target.value })} /></Field>{!six && <p className="small">{t('Se il tuo nome è in una sestiglia, qui compare il suo colore.', 'If your name is in a six, its colour shows here.')} <a href="#/gruppi">{t('Vai alle sestiglie', 'Go to the sixes')}</a></p>}</section></div>}
    {tab === 'giungla' && <Reader />}{tab === 'prede' && <PreyList />}{tab === 'kim' && <Kim />}
  </Page>
}
function Reader() {
  const { hunt } = useStore(), first = CHAPTERS.findIndex((_, i) => !hunt.read.includes(String(i)))
  const [i, setI] = useState(first < 0 ? 0 : first), [talk, setTalk] = useState(false), c = CHAPTERS[i], can = 'speechSynthesis' in window
  useEffect(() => () => { if (can) speechSynthesis.cancel() }, [])
  const open = (n: number) => { if (can) speechSynthesis.cancel(); setTalk(false); setI(n) }
  const read = () => { speechSynthesis.cancel(); if (talk) return setTalk(false); const u = new SpeechSynthesisUtterance(l(c.text)); u.lang = locale(); u.rate = 0.92; u.onend = u.onerror = () => setTalk(false); speechSynthesis.speak(u); setTalk(true) }
  const done = hunt.read.includes(String(i))
  return <div className="reader"><nav aria-label={t('Capitoli', 'Chapters')}>{CHAPTERS.map((x, n) => <button key={n} aria-current={n === i ? 'page' : undefined} onClick={() => open(n)}><span>{hunt.read.includes(String(n)) ? <Icon n="paw" s={20} /> : n + 1}</span>{l(x.title)}</button>)}</nav>
    <article className="leafpage" key={i}><small>{t(`Capitolo ${i + 1} di ${CHAPTERS.length}`, `Chapter ${i + 1} of ${CHAPTERS.length}`)}</small><h2>{l(c.title)}</h2><p>{l(c.text)}</p><p className="ask-line">{l(c.ask)}</p><div className="row">{can && <button className="btn ghost" onClick={read}>{talk ? t('Ferma la lettura', 'Stop reading') : t('Leggi ad alta voce', 'Read aloud')}</button>}<button className="btn" onClick={() => { if (!done) set(x => ({ hunt: { ...x.hunt, read: [...x.hunt.read, String(i)] } })); if (i < CHAPTERS.length - 1) open(i + 1); else say(t('Hai finito il libro. Buona caccia!', 'You finished the book. Good hunting!')) }}>{i < CHAPTERS.length - 1 ? t('L’ho letto, avanti', 'Read it, next') : t('L’ho finito', 'I finished it')}</button></div><small>{t('Raccontato da noi, dai Libri della Giungla di Rudyard Kipling.', 'Retold by us from Rudyard Kipling’s Jungle Books.')}</small></article></div>
}

/* ---------- Specialità ---------- */
export function Badges() {
  const s = useStore()
  const [id, setId] = useState(''), b = SPECIALTIES.find(x => x.id === id), st = s.spec[id], ref = (n: HTMLElement | null) => n?.scrollIntoView({ block: 'nearest' })
  const save = (goals: { text: string; done: boolean }[], at?: string) => set(x => ({ spec: { ...x.spec, [id]: { goals, at } } }))
  const goals = st?.goals ?? ['', '', ''].map(text => ({ text, done: false })), full = goals.every(g => g.text.trim() && g.done), won = SPECIALTIES.filter(x => s.spec[x.id]?.at).length
  return <Page title={t('Specialità', 'Specialities')} lead={won === 1 ? t('La prima è cucita sulla manica. Il filo grigio aspetta le altre.', 'The first is on your sleeve. Grey thread is waiting for the rest.') : won ? t(`${won} cucite sulla manica. Il filo grigio aspetta le altre.`, `${won} sewn on your sleeve. Grey thread is waiting for the rest.`) : t('Scegline una, fissa tre mete, e il distintivo prende colore.', 'Choose one, set three goals, and the badge gains its colour.')}>
    {b && <section className="card badge-open" ref={ref}><Patch icon={b.icon} color={b.color} size={132} off={!st?.at} /><div className="form"><div className="card-head"><h2>{l(b.name)}</h2><IconBtn n="x" label={t('Chiudi', 'Close')} onClick={() => setId('')} /></div><p>{t('Un’idea: ', 'An idea: ')}{l(b.ideas)}.</p>{goals.map((g, i) => <div key={i} className="goal-row"><input type="checkbox" aria-label={t(`Meta ${i + 1} raggiunta`, `Goal ${i + 1} reached`)} checked={g.done} disabled={!g.text.trim()} onChange={() => save(goals.map((y, k) => k === i ? { ...y, done: !y.done } : y), undefined)} /><input aria-label={t(`Meta ${i + 1}`, `Goal ${i + 1}`)} maxLength={140} placeholder={[t('Imparo a…', 'I learn to…'), t('Faccio…', 'I do…'), t('Insegno o metto al servizio…', 'I teach or put to use…')][i]} value={g.text} onChange={e => save(goals.map((y, k) => k === i ? { text: e.target.value, done: e.target.value.trim() ? y.done : false } : y), undefined)} /></div>)}
      {st?.at ? <p><b>{t('Conquistata il ', 'Earned on ')}{fmtDate(st.at)}</b></p> : <button className="btn" disabled={!full} onClick={() => { save(goals, today()); say(t('Conquistata. Fattela consegnare dal tuo capo!', 'Earned. Let your leader award it!')) }}>{t('Conquistata', 'Earned')}</button>}</div></section>}
    <div className="wall">{SPECIALTIES.map((x, i) => { const y = s.spec[x.id], n = y?.goals.filter(g => g.done).length ?? 0; return <button key={x.id} aria-pressed={x.id === id} onClick={() => { setId(x.id); scrollTo({ top: 200, behavior: 'smooth' }) }}><Patch icon={x.icon} color={x.color} size={92} off={!y?.at} /><b>{l(x.name)}</b><span>{y?.at ? t('conquistata', 'earned') : y ? t(`${n} mete su 3`, `${n} of 3 goals`) : t('da cominciare', 'not started')}</span></button> })}</div>
    <p className="small">{t('Elenco di Passo, non quello ufficiale: mete e consegna si decidono con i capi e la squadriglia.', 'Passo’s own list, not the official one: agree goals and awards with your leaders and patrol.')}</p>
  </Page>
}

/* ---------- Canzoniere ---------- */
type Tag = 'tutti' | 'fuoco' | 'messa' | 'miei' | 'cuore'
export function Songbook() {
  const s = useStore()
  const want = useRoute().split('/')[1] ?? '', [id, setId] = useState(want), [q, setQ] = useState(''), [tag, setTag] = useState<Tag>('tutti'), [f, setF] = useState<{ title: string; body: string } | null>(null)
  const all = [...SONGS.map(x => ({ ...x, tag: 'fuoco' })), ...MORE_SONGS, ...s.songs.map(x => ({ ...x, tag: 'miei' }))].sort((a, b) => a.title.localeCompare(b.title)), x = all.find(y => y.id === id)
  const n = (z: string) => z.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const list = all.filter(y => (tag === 'tutti' || y.tag === tag || tag === 'cuore' && s.favs.includes(y.id)) && (!q || n(y.title + ' ' + y.body.replace(/\[[^\]]*\]/g, '')).includes(n(q.trim()))))
  if (x) return <Song x={x} back={() => setId('')} />
  return <Page title={t('Canzoniere', 'Songbook')} lead={t('Pochi canti liberi da diritti per cominciare: gli altri li incolli tu.', 'A few copyright-free songs to start: paste in the rest.')}>
    <div className="card form"><Field label={t('Cerca per titolo o per una parola del testo', 'Search by title or a word in the lyrics')}><input type="search" value={q} onChange={e => setQ(e.target.value)} /></Field><Tabs label={t('Raccolta', 'Collection')} value={tag} onChange={setTag} items={[['tutti', t('Tutti', 'All')], ['fuoco', t('Attorno al fuoco', 'Campfire')], ['messa', t('Messa', 'Mass')], ['miei', t('Aggiunti da me', 'Added by me')], ['cuore', t('Preferiti', 'Favourites')]]} />
      <ul className="rows">{list.map(y => <li key={y.id}><button className="row-open" onClick={() => setId(y.id)}><b>{y.title}</b></button><button className="icon-btn fav" aria-pressed={s.favs.includes(y.id)} aria-label={t(`Preferito: ${y.title}`, `Favourite: ${y.title}`)} onClick={() => set({ favs: s.favs.includes(y.id) ? s.favs.filter(z => z !== y.id) : [...s.favs, y.id] })}><Icon n="star" s={22} /></button>{y.tag === 'miei' && <IconBtn n="x" label={t(`Elimina ${y.title}`, `Delete ${y.title}`)} onClick={() => drop('songs', y.id)} />}</li>)}</ul>{!list.length && <Empty>{t('Nessun canto qui. Puoi aggiungerlo tu.', 'No songs here. You can add one.')}</Empty>}</div>
    {f ? <form className="card form" onSubmit={e => { e.preventDefault(); if (!f.title.trim() || !f.body.trim()) return; set(y => ({ songs: [...y.songs, { id: uid(), title: f.title.trim(), body: f.body }] })); setF(null) }}><Field label={t('Titolo', 'Title')}><input required value={f.title} maxLength={80} onChange={e => setF({ ...f, title: e.target.value })} /></Field><Field label={t('Testo', 'Lyrics')} hint={t('Accordi tra parentesi quadre: [C]parola [Am]parola. Resta sul tuo dispositivo.', 'Chords in square brackets: [C]word [Am]word. It stays on your device.')}><textarea required rows={10} value={f.body} onChange={e => setF({ ...f, body: e.target.value })} /></Field><div className="row"><button className="btn">{t('Salva canto', 'Save song')}</button><button type="button" className="btn ghost" onClick={() => setF(null)}>{t('Lascia perdere', 'Cancel')}</button></div></form> : <button className="btn" onClick={() => setF({ title: '', body: '' })}><Icon n="plus" s={20} />{t('Aggiungi un canto', 'Add a song')}</button>}
  </Page>
}
function Song({ x, back }: { x: { title: string; body: string }; back: () => void }) {
  const s = useStore()
  const [by, setBy] = useState(0), [ita, setIta] = useState(s.lang === 'it'), [show, setShow] = useState(true), [size, setSize] = useState(1.2), [roll, setRoll] = useState(false)
  useEffect(() => { if (!roll) return; let y = scrollY; const i = setInterval(() => { y += 0.6; scrollTo(0, y); if (y + innerHeight >= document.documentElement.scrollHeight - 2) setRoll(false) }, 40); return () => clearInterval(i) }, [roll])
  return <Page title={x.title}><div className="row song-bar"><button className="btn ghost" onClick={back}><Icon n="back" s={20} />{t('Tutti i canti', 'All songs')}</button><button className="btn ghost" onClick={() => setRoll(!roll)}>{roll ? t('Ferma', 'Stop') : t('Scorri da solo', 'Auto-scroll')}</button><span className="counter"><button aria-label={t('Abbassa di mezzo tono', 'Down a semitone')} onClick={() => setBy(by - 1)}>−</button><b>{by > 0 ? '+' + by : by}</b><button aria-label={t('Alza di mezzo tono', 'Up a semitone')} onClick={() => setBy(by + 1)}>+</button></span><span className="counter"><button aria-label={t('Testo più piccolo', 'Smaller text')} disabled={size <= 0.9} onClick={() => setSize(size - 0.15)}>A</button><button aria-label={t('Testo più grande', 'Larger text')} disabled={size >= 2.2} onClick={() => setSize(size + 0.15)}><b>A</b></button></span><label className="check"><input type="checkbox" checked={show} onChange={e => setShow(e.target.checked)} />{t('Accordi', 'Chords')}</label><label className="check"><input type="checkbox" checked={ita} onChange={e => setIta(e.target.checked)} />Do Re Mi</label></div>
    <div className={show ? 'song' : 'song plain'} style={{ fontSize: size + 'rem' }}>{x.body.split('\n').map((line, i) => line ? <p key={i}>{parseLine(line).map((p, j) => <span key={j} className="bit">{show && p.ch && <b>{chord(p.ch, by, ita)}</b>}{p.tx || ' '}</span>)}</p> : <br key={i} />)}</div></Page>
}
