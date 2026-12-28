import { useEffect, useState, type CSSProperties } from 'react'
import { C, Scene, TONE, on } from '../art'
import { getCloud, login, register, reset, useCloud } from '../cloud'
import { ASSOCS, assocOf, sectionOf, type World } from '../data/sections'
import { GROUPS } from '../features'
import { Icon } from '../icons'
import { day, plus } from '../logic'
import { enterSection, get, l, locale, set, t, today, useStore, type L } from '../store'
import { Field, Tabs, go, say, useAct, useTone } from '../ui'
import { Mark } from '../App'
import { paintKind } from './calendar'
import { settleIn } from './group'

export const LangSwitch = () => { const s = useStore(); return <Tabs label="Lingua / Language" value={s.lang} onChange={lang => set({ lang })} items={[['it', 'Italiano'], ['en', 'English']]} /> }
const block = (c: string) => ({ '--c': c, '--on': on(c) }) as CSSProperties

/* ---------- Anteprima ---------- */
const DEMO: Record<World, { name: L; who: L; events: { kind: string; title: L; place: L; n: number; time?: string; si: number; no: number; wait: number }[]; notice: L; from: L }> = {
  branco: { name: ['Branco', 'Cubs'], who: ['24 lupetti e 5 capi', '24 cubs and 5 leaders'], notice: ['Scarponi e borraccia: si cammina!', 'Boots and water bottle: we are walking!'], from: ['Akela', 'Akela'], events: [{ kind: 'riunione', title: ['Riunione di branco', 'Pack meeting'], place: ['sede', 'the den'], n: 0, time: '15:30', si: 17, no: 3, wait: 4 }, { kind: 'uscita', title: ['Caccia nel bosco', 'Hunt in the woods'], place: ['Val Sangone', 'Riverside woods'], n: 15, si: 12, no: 1, wait: 11 }] },
  reparto: { name: ['Reparto', 'Scouts'], who: ['4 squadriglie', '4 patrols'], notice: ['Ogni squadriglia porta i suoi pali.', 'Each patrol brings its own poles.'], from: ['Capo reparto', 'Scout leader'], events: [{ kind: 'uscita', title: ['Uscita di squadriglia', 'Patrol outing'], place: ['bosco alto', 'the upper woods'], n: 1, time: '9:00', si: 21, no: 2, wait: 5 }, { kind: 'campo', title: ['Campo di reparto', 'Troop camp'], place: ['Pian del Colle', 'Hilltop field'], n: 21, si: 19, no: 0, wait: 9 }] },
  strada: { name: ['Clan', 'Rovers'], who: ['16 tra rover e scolte', '16 rovers'], notice: ['Chi ha una macchina per domenica?', 'Who has a car for Sunday?'], from: ['Capo clan', 'Crew leader'], events: [{ kind: 'servizio', title: ['Servizio alla mensa', 'Soup kitchen'], place: ['in centro', 'downtown'], n: 2, time: '18:30', si: 6, no: 1, wait: 9 }, { kind: 'uscita', title: ['Route di clan', 'Crew route'], place: ['quattro tappe', 'four stages'], n: 30, si: 11, no: 2, wait: 3 }] },
  coca: { name: ['Co.Ca.', 'Leaders'], who: ['18 capi', '18 leaders'], notice: ['Portate le quote dei censimenti.', 'Bring the membership fees.'], from: ['Capogruppo', 'Group leader'], events: [{ kind: 'coca', title: ['Riunione di Co.Ca.', 'Leaders’ meeting'], place: ['sede', 'the den'], n: 3, time: '21:00', si: 14, no: 2, wait: 2 }, { kind: 'fondi', title: ['Vendita delle torte', 'Cake sale'], place: ['sagrato', 'church square'], n: 9, time: '10:00', si: 9, no: 0, wait: 9 }] },
}
function Demo() {
  const [w, setW] = useState<World>('branco'), [mine, setMine] = useState<Record<string, 'si' | 'no'>>({}), d = DEMO[w], c = TONE[w], [n] = useState(() => (6 - new Date().getDay() + 7) % 7 || 7)
  return <div className="demo" style={block(c)}>
    <div className="demo-tabs" role="group" aria-label={t('Branca', 'Section')}>{(Object.keys(DEMO) as World[]).map(x => <button type="button" key={x} aria-pressed={x === w} style={block(TONE[x])} onClick={() => setW(x)}>{l(DEMO[x].name)}</button>)}</div>
    <div className="demo-in"><div className="demo-head"><div><h3>{l(d.name)}</h3><p>{l(d.who)}</p></div><Scene world={w} /></div>
      {d.events.map((e, i) => { const k = w + i, m = mine[k], date = day(plus(today(), n + e.n)); return <article key={k} className="evt" style={paintKind(e.kind)}><time><b>{date.getDate()}</b><span>{date.toLocaleDateString(locale(), { month: 'short' })}</span></time><div className="evt-in"><h3>{l(e.title)}</h3><p>{date.toLocaleDateString(locale(), { weekday: 'long' })}{e.time && `, ${e.time}`}, {l(e.place)}</p>
        <div className="rsvp"><div className="pair" role="group" aria-label={l(e.title)}><button type="button" aria-pressed={m === 'si'} onClick={() => setMine({ ...mine, [k]: 'si' })}>{t('Ci sono', 'I’m in')}</button><button type="button" aria-pressed={m === 'no'} onClick={() => setMine({ ...mine, [k]: 'no' })}>{t('Non ci sono', 'Can’t come')}</button></div><p aria-live="polite">{t(`Presenti ${e.si + +(m === 'si')}, assenti ${e.no + +(m === 'no')}, da sentire ${e.wait - +!!m}`, `${e.si + +(m === 'si')} in, ${e.no + +(m === 'no')} out, ${e.wait - +!!m} to hear from`)}</p></div></div></article> })}
      <p className="demo-note"><b>{l(d.from)}:</b> {l(d.notice)}</p></div>
    <p className="demo-foot">{t('Esempio con dati inventati. Prova a rispondere.', 'Example with made-up data. Try answering.')}</p>
  </div>
}

export function Welcome() {
  const s = useStore(), { user } = useCloud(), known = s.profile
  useTone(C.y)
  useEffect(() => { document.title = 'Passo' }, [])
  const stay = () => { set({ guest: true }); go(known ? '' : 'prova') }
  const doors = user ? <a className="btn big" href="#/entra">{t('Entra nel tuo gruppo', 'Join your group')}</a> : <><a className="btn big" href="#/registrati">{t('Registrati', 'Sign up')}</a><a className="btn ghost big" href="#/accedi">{t('Accedi', 'Sign in')}</a></>
  return <main className="welcome" id="main">
    <header className="w-top"><span className="brand"><Mark />Passo</span><LangSwitch />{!user && <a className="w-login" href="#/accedi">{t('Accedi', 'Sign in')}</a>}</header>
    <section className="w-hero blk" style={block(C.y)}><div><h1>{t('Sabato si va nel bosco.', 'Saturday, we’re in the woods.')}</h1><p>{t('Passo tiene insieme il tuo gruppo scout: il calendario della branca, gli avvisi dei capi, chi viene e chi porta cosa.', 'Passo keeps your Scout group together: your section’s calendar, leaders’ notices, who is coming and who brings what.')}</p><div className="row">{doors}</div>
      <button className="link" onClick={stay}>{known ? t(`Continua come ${known.name}, senza account`, `Continue as ${known.name}, without an account`) : t('Provala senza account', 'Try it without an account')}</button></div><Scene world="branco" /></section>
    <section className="w-demo"><div><h2>{t('Ogni branca ha il suo calendario', 'Every section has its own calendar')}</h2><p>{t('Un capo scrive l’appuntamento una volta. Lo vedono tutti quelli della branca, rispondono con un tocco e si dividono le cose da portare.', 'A leader writes the event once. Everyone in the section sees it, answers with one tap and shares out what to bring.')}</p><p>{t('Le riunioni del branco non finiscono nel calendario del clan. Le feste di gruppo sì, a tutti.', 'Cub meetings stay out of the rovers’ calendar. Group celebrations reach everyone.')}</p></div><Demo /></section>
    <section className="w-how"><h2>{t('Come si apre un gruppo', 'How a group opens')}</h2><ol>{([[C.b, t('Un capo lo crea', 'A leader creates it'), t('Nome, città, associazione. Diventa amministratore e può nominarne altri.', 'Name, town, association. They become administrator and can appoint others.')], [C.r, t('Manda i codici', 'They send the codes'), t('Ogni branca ha il suo: una riga nella chat dei genitori e siete a posto.', 'Each section has its own: one line in the parents’ chat and you are set.')], [C.g, t('Approva chi conosce', 'They approve who they know'), t('Nessuno vede niente finché un capo non lo fa entrare.', 'Nobody sees anything until a leader lets them in.')]] as const).map(([c, a, b], i) => <li key={a} className="blk" style={block(c)}><b>{i + 1}</b><h3>{a}</h3><p>{b}</p></li>)}</ol></section>
    <section className="w-all"><h2>{t('E tutto il resto dello zaino', 'And everything else in the rucksack')}</h2><p>{t('Funziona anche senza rete, al campo.', 'It works offline too, at camp.')}</p><ul>{GROUPS.flatMap(g => g.items).filter(f => !['gruppo', 'calendario'].includes(f.route)).map(f => <li key={f.route} className="blk" style={block(f.color)}><Icon n={f.icon} s={30} />{l(f.name)}</li>)}</ul></section>
    <section className="w-end blk" style={block(C.b)}><h2>{t('Niente pubblicità, niente classifiche, nessuna chat privata tra adulti e ragazzi.', 'No ads, no rankings, no private chat between adults and young people.')}</h2><div className="row">{doors}</div><p>{t('Il diario e il sentiero restano sul tuo dispositivo. Al gruppo arrivano solo nome, email, branca, presenze e passaggi in auto. Passo è un progetto indipendente, non un’app ufficiale delle associazioni.', 'Your journal and path stay on your device. The group only gets your name, email, section, attendance and lifts by car. Passo is an independent project, not an official association app.')}</p></section>
  </main>
}

/* ---------- Accesso ---------- */
type Mode = 'accedi' | 'registrati' | 'recupero'
export function Auth({ mode }: { mode: Mode }) {
  const [f, setF] = useState({ name: '', email: '', password: '', code: '', age: false }), [show, setShow] = useState(false), [secret, setSecret] = useState(''), { busy, err, run } = useAct(), w: World = { accedi: 'reparto', registrati: 'branco', recupero: 'coca' }[mode] as World, c = TONE[w]
  const next = () => { const m = getCloud().memberships[0]; if (m && !get().profile) settleIn(m.assoc, m.section, m.role); const p = sessionStorage.getItem('invito'); go(p || mode === 'registrati' ? 'entra' : '') }
  useTone(c)
  const title = secret ? t('Segna questo codice', 'Write this code down') : { accedi: t('Bentornato al campo', 'Back at camp'), registrati: t('Mettiti in cammino', 'Start walking'), recupero: t('Password nuova', 'New password') }[mode]
  useEffect(() => { document.title = title + ' · Passo' }, [title])
  const send = async () => { let r = ''; const ok = await run(async () => { if (mode === 'registrati') r = await register({ name: f.name.trim(), email: f.email.trim(), password: f.password, age: f.age }); else if (mode === 'recupero') r = await reset({ email: f.email.trim(), code: f.code, password: f.password }); else await login(f.email.trim(), f.password) }); if (ok) { if (r) setSecret(r); else next() } }
  return <main className="auth" id="main"><section className="auth-art blk" style={block(c)}><a className="brand" href="#/benvenuto"><Mark />Passo</a><h1>{title}</h1><Scene world={w} /></section>
    <section className="auth-form">{secret ? <div className="form"><p className="lead">{t('Serve per scegliere una password nuova se dimentichi la tua. Non lo vedrai più: scrivilo sul quaderno o fai una foto.', 'You need it to choose a new password if you forget yours. You won’t see it again: write it in your notebook or take a photo.')}</p><output className="code-big">{secret}</output><div className="row"><button className="btn big" onClick={next}>{t('L’ho segnato', 'I’ve written it down')}</button><button className="btn ghost" onClick={() => navigator.clipboard.writeText(secret).then(() => say(t('Copiato', 'Copied')), () => say(t('Non riesco a copiare', 'I can’t copy')))}><Icon n="copy" s={20} />{t('Copia', 'Copy')}</button></div></div>
      : <form className="form" onSubmit={e => { e.preventDefault(); void send() }}>
        {mode !== 'recupero' && <Tabs label={t('Account', 'Account')} value={mode} onChange={m => go(m)} items={[['registrati', t('Registrati', 'Sign up')], ['accedi', t('Accedi', 'Sign in')]]} />}
        {mode === 'registrati' && <Field label={t('Come ti chiami', 'Your name')} hint={t('Nome e iniziale del cognome bastano: serve ai capi per riconoscerti.', 'First name and last initial are enough: leaders need to recognise you.')}><input required maxLength={40} autoComplete="name" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></Field>}
        <Field label="Email"><input required type="email" autoComplete="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} /></Field>
        {mode === 'recupero' && <Field label={t('Codice di recupero', 'Recovery code')} hint={t('Quello di 16 caratteri che hai segnato quando ti sei registrato.', 'The 16 characters you wrote down when you signed up.')}><input required className="code-in" autoComplete="off" spellCheck={false} value={f.code} onChange={e => setF({ ...f, code: e.target.value.toUpperCase() })} /></Field>}
        <Field label={mode === 'accedi' ? 'Password' : t('Scegli una password', 'Choose a password')} hint={mode === 'accedi' ? undefined : t('Almeno 10 caratteri. Tre parole a caso vanno benissimo.', 'At least 10 characters. Three random words work well.')}><input required type={show ? 'text' : 'password'} minLength={mode === 'accedi' ? undefined : 10} autoComplete={mode === 'accedi' ? 'current-password' : 'new-password'} value={f.password} onChange={e => setF({ ...f, password: e.target.value })} /></Field>
        <label className="check"><input type="checkbox" checked={show} onChange={e => setShow(e.target.checked)} />{t('Mostra la password', 'Show password')}</label>
        {mode === 'registrati' && <label className="check"><input type="checkbox" required checked={f.age} onChange={e => setF({ ...f, age: e.target.checked })} />{t('Ho almeno 14 anni (16 dove la legge lo chiede). Per i più piccoli si registra un genitore.', 'I am at least 14 (16 where the law requires it). For younger children, a parent signs up.')}</label>}
        {err && <p className="err" role="alert">{err}</p>}
        <button className="btn big" disabled={busy}>{busy ? t('Un attimo…', 'One moment…') : { accedi: t('Accedi', 'Sign in'), registrati: t('Crea l’account', 'Create account'), recupero: t('Cambia password', 'Change password') }[mode]}</button>
        <div className="row tight">{mode === 'accedi' && <a className="link" href="#/recupero">{t('Ho dimenticato la password', 'I forgot my password')}</a>}{mode === 'recupero' && <a className="link" href="#/accedi">{t('Torna all’accesso', 'Back to sign in')}</a>}<a className="link" href="#/benvenuto">{t('Cos’è Passo', 'What is Passo')}</a></div></form>}</section></main>
}

/* ---------- Senza account ---------- */
export function Start() {
  const { user } = useCloud(), [name, setName] = useState(user?.name ?? ''), [assoc, setAssoc] = useState('agesci'), [section, setSection] = useState('agesci-lc'), sec = sectionOf(assoc, section), c = TONE[sec.world]
  useTone(c)
  return <main className="auth" id="main"><section className="auth-art blk" style={block(c)}><a className="brand" href="#/benvenuto"><Mark />Passo</a><h1>{l(sec.name)}</h1><Scene world={sec.world} /></section>
    <section className="auth-form"><form className="form" onSubmit={e => { e.preventDefault(); enterSection(name.trim() || t('scout', 'Scout'), assoc, sec.id); set({ guest: true }); go('') }}>
      <LangSwitch /><Field label={t('Come ti chiamano?', 'What do they call you?')} hint={t('Basta un soprannome.', 'A nickname is enough.')}><input value={name} maxLength={24} autoComplete="off" onChange={e => setName(e.target.value)} /></Field>
      <Field label={t('La tua associazione', 'Your association')}><select value={assoc} onChange={e => { setAssoc(e.target.value); const same = assocOf(e.target.value).sections.find(x => x.world === sec.world); setSection((same ?? assocOf(e.target.value).sections[0]).id) }}>{ASSOCS.map(a => <option key={a.id} value={a.id}>{a.name} ({l(a.country)})</option>)}</select></Field>
      <fieldset className="choice"><legend>{t('Dove sei adesso?', 'Where are you now?')}</legend>{assocOf(assoc).sections.map(x => <label key={x.id} style={block(TONE[x.world])}><input type="radio" name="section" checked={x.id === sec.id} onChange={() => setSection(x.id)} /><b>{l(x.name)}</b><span>{x.ages}</span></label>)}</fieldset>
      <button className="btn big">{t('Mettiti in cammino', 'Start walking')}</button><p className="small">{t('Quello che scrivi resta su questo dispositivo. Il gruppo lo aggiungi quando vuoi.', 'What you write stays on this device. Add your group whenever you like.')}</p></form></section></main>
}
