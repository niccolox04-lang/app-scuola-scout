import { useState } from 'react'
import { SONGS } from '../data/content'
import { CATECHESIS, MASS_PARTS, MORE_SONGS, PRAYERS } from '../data/more'
import { anySection } from '../data/sections'
import { Icon } from '../icons'
import { day, iso, liturgy, plus } from '../logic'
import { fmtDate, l, locale, set, t, today, uid, useStore, type Mass as M } from '../store'
import { Empty, Field, IconBtn, Page, Tabs, drop, say } from '../ui'

const nextSunday = () => { const n = new Date(); return plus(iso(n), (7 - n.getDay()) % 7) }
export function Mass() {
  const s = useStore()
  const [open, setOpen] = useState('')
  const m = s.masses.find(x => x.id === open), sun = nextSunday(), lit = liturgy(sun)
  const add = (date: string) => { const id = uid(); set(x => ({ masses: [...x.masses, { id, date, title: '', parts: {}, prayers: '' }] })); setOpen(id) }
  if (m) return <Plan m={m} back={() => setOpen('')} />
  return <Page title={t('Messa', 'Mass')} lead={t('Letture, canti e chi fa cosa, su un foglio solo.', 'Readings, songs and who does what, on one sheet.')}>
    <section className={'card sunday ' + lit.colour}><small>{day(sun).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' })}</small><h2>{l(lit.name)}</h2><p>{l(lit.season)}, {t('anno', 'year')} {lit.cycle}. {t(`Colore ${lit.colour}.`, `Colour: ${{ viola: 'purple', bianco: 'white', verde: 'green', rosso: 'red', rosa: 'rose' }[lit.colour]}.`)}{!lit.gloria && ' ' + t('Non si dice il Gloria.', 'No Gloria.')}{!lit.alleluia && ' ' + t('Non si canta l’Alleluia.', 'No Alleluia.')}</p><div className="row"><button className="btn" onClick={() => add(sun)}>{t('Prepara questa messa', 'Prepare this Mass')}</button><Readings date={sun} /></div></section>
    <section className="card"><h2>{t('Messe preparate', 'Prepared Masses')}</h2><ul className="rows">{[...s.masses].sort((a, b) => b.date.localeCompare(a.date)).map(x => <li key={x.id}><button className="row-open" onClick={() => setOpen(x.id)}><b>{x.title || l(liturgy(x.date).name)}</b><span>{fmtDate(x.date)}</span></button><IconBtn n="x" label={t('Elimina', 'Delete')} onClick={() => drop('masses', x.id)} /></li>)}</ul>{!s.masses.length && <Empty>{t('Nessuna ancora. Comincia da domenica, o dalla messa del campo.', 'None yet. Start with Sunday, or with the camp Mass.')}</Empty>}<button className="btn ghost" onClick={() => add(today())}>{t('Messa in un altro giorno', 'Mass on another day')}</button></section>
    <p className="small">{t('Calendario per il rito romano in Italia. Le celebrazioni locali e i patroni possono cambiarlo: vale sempre quello che dice l’assistente.', 'Calendar for the Roman rite in Italy. Local feasts may change it: your chaplain has the last word.')}</p>
  </Page>
}
const Readings = ({ date }: { date: string }) => <a className="btn ghost" href={`https://www.chiesacattolica.it/liturgia-del-giorno/?data-liturgia=${date.replace(/-/g, '')}`} target="_blank" rel="noopener noreferrer">{t('Letture sul sito CEI', 'Readings on the CEI site')}</a>
function Plan({ m, back }: { m: M; back: () => void }) {
  const s = useStore(), lit = liturgy(m.date)
  const save = (p: Partial<M>) => set(x => ({ masses: x.masses.map(y => y.id === m.id ? { ...y, ...p } : y) }))
  const part = (id: string, p: Partial<{ who: string; what: string }>) => save({ parts: { ...m.parts, [id]: { ...{ who: '', what: '' }, ...m.parts[id], ...p } } })
  return <Page title={m.title || l(lit.name)} lead={`${fmtDate(m.date)}, ${t('anno', 'year')} ${lit.cycle}`}>
    <div className="row no-print"><button className="btn ghost" onClick={back}><Icon n="back" s={20} />{t('Tutte le messe', 'All Masses')}</button><Readings date={m.date} /><button className="btn ghost" onClick={() => print()}>{t('Stampa', 'Print')}</button></div>
    <div className="cols no-print"><Field label={t('Titolo, se vuoi', 'Title, if you like')}><input value={m.title} maxLength={80} placeholder={l(lit.name)} onChange={e => save({ title: e.target.value })} /></Field><Field label={t('Giorno', 'Day')}><input type="date" value={m.date} onChange={e => e.target.value && save({ date: e.target.value })} /></Field></div>
    <section className="card"><ol className="mass">{MASS_PARTS.map(p => { const off = p.when === 'gloria' ? !lit.gloria : p.when === 'alleluia' ? !lit.alleluia : false; return <li key={p.id} className={off ? 'off' : ''}><b>{l(p.name)}{off && <small>{t('in questo giorno si omette', 'omitted on this day')}</small>}</b><input aria-label={`${l(p.name)}: ${p.song ? t('canto', 'song') : t('testo', 'text')}`} list={p.song ? 'canti' : undefined} placeholder={p.song ? t('Quale canto', 'Which song') : t('Riferimento o testo', 'Reference or text')} value={m.parts[p.id]?.what ?? ''} onChange={e => part(p.id, { what: e.target.value })} /><input aria-label={`${l(p.name)}: ${t('chi', 'who')}`} list="chi" placeholder={t('Chi', 'Who')} value={m.parts[p.id]?.who ?? ''} onChange={e => part(p.id, { who: e.target.value })} /></li> })}</ol><datalist id="canti">{[...SONGS, ...MORE_SONGS, ...s.songs].map(x => <option key={x.id} value={x.title} />)}</datalist><datalist id="chi">{s.groups.map(g => <option key={g.id} value={g.name} />)}{s.roster.map(g => <option key={g.id} value={g.name} />)}</datalist></section>
    <section className="card"><Field label={t('Preghiere dei fedeli scritte da voi', 'Your prayers of the faithful')} hint={t('Una per riga: per chi preghiamo, e che cosa chiediamo.', 'One per line: who we pray for, and what we ask.')}><textarea rows={6} value={m.prayers} onChange={e => save({ prayers: e.target.value })} /></Field></section>
  </Page>
}

export function Faith() {
  const s = useStore(), stage = anySection(s.profile!.section)?.stage ?? 'scouts'
  const [tab, setTab] = useState<'catechesi' | 'preghiere'>('catechesi'), [all, setAll] = useState(stage === 'leader')
  const [f, setF] = useState<{ title: string; body: string } | null>(null)
  const list = CATECHESIS.filter(c => all || c.stages.includes(stage))
  return <Page title={t('Catechesi e preghiera', 'Faith and prayer')} lead={t('Incontri da vivere, non da ascoltare seduti.', 'Sessions to live, not to sit through.')}>
    <Tabs label={t('Vista', 'View')} value={tab} onChange={setTab} items={[['catechesi', t('Catechesi', 'Faith sessions')], ['preghiere', t('Preghiere', 'Prayers')]]} />
    {tab === 'catechesi' ? <><label className="check"><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} />{t('Mostra quelle di tutte le branche', 'Show all sections')}</label><div className="path-cards">{list.map(c => <article key={c.id} className="card"><small>{c.ref} · {c.min} min</small><h2>{l(c.title)}</h2><p className="big-idea">{l(c.idea)}</p><p>{l(c.doing)}</p><p className="ask-line">{l(c.ask)}</p><button className="btn ghost" onClick={() => { set(x => ({ acts: [...x.acts, { id: uid(), title: l(c.title), aim: l(c.idea), how: `${l(c.doing)}\n${l(c.ask)}`, kit: c.ref, min: c.min }] })); say(t('Copiata tra le vostre attività', 'Copied to your activities')) }}>{t('Copia tra le nostre attività', 'Copy to our activities')}</button></article>)}</div><p className="small">{t('Tracce scritte per Passo: rivedetele con l’assistente e adattatele ai ragazzi.', 'Outlines written for Passo: review them with your chaplain and adapt them.')}</p></>
      : <><div className="path-cards">{[...PRAYERS, ...s.prayers].map(p => <article key={p.id} className="card prayer"><h2>{p.title}</h2><p>{p.body}</p>{s.prayers.includes(p) && <button className="link" onClick={() => drop('prayers', p.id)}>{t('Elimina', 'Delete')}</button>}</article>)}</div>
        {f ? <form className="card form" onSubmit={e => { e.preventDefault(); if (!f.title.trim() || !f.body.trim()) return; set(x => ({ prayers: [...x.prayers, { id: uid(), title: f.title.trim(), body: f.body.trim() }] })); setF(null) }}><Field label={t('Titolo', 'Title')}><input required autoFocus value={f.title} maxLength={80} onChange={e => setF({ ...f, title: e.target.value })} /></Field><Field label={t('Testo', 'Text')}><textarea required rows={6} value={f.body} onChange={e => setF({ ...f, body: e.target.value })} /></Field><div className="row"><button className="btn">{t('Salva', 'Save')}</button><button type="button" className="btn ghost" onClick={() => setF(null)}>{t('Lascia perdere', 'Cancel')}</button></div></form> : <button className="btn" onClick={() => setF({ title: '', body: '' })}><Icon n="plus" s={20} />{t('Aggiungi una preghiera', 'Add a prayer')}</button>}</>}
  </Page>
}
