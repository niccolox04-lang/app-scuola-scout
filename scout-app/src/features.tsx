import { useMemo, useState, type CSSProperties, type FC } from 'react'
import type { World } from './data/sections'
import { C, on } from './art'
import { Icon } from './icons'
import { DISHES } from './data/camp'
import { CASES, LISTEN } from './data/care'
import { ACTIVITIES, CATECHESIS, MORE_SONGS, PRAYERS } from './data/more'
import { AID, GAMES, SONGS } from './data/content'
import { SKY } from './data/world'
import { KNOTS } from './knots'
import { Calendar } from './screens/calendar'
import { Camp, Forms, Letters, Menu, Store } from './screens/camp'
import { GroupPage } from './screens/group'
import { Badges, Hunt, Songbook } from './screens/growth'
import { Diary, Path } from './screens/main'
import { Cash, Census, Funds } from './screens/money'
import { Road, Unit } from './screens/places'
import { Cases, Listen, Meteo, Safeguard, Sos } from './screens/safe'
import { Faith, Mass } from './screens/spirit'
import { Activities, Groups, News, Rota } from './screens/together'
import { Aid, Compass, Games, Kitchen, Knots, Light, Messages, Pack, Trail } from './screens/tools'
import { Europe, Measure, Projects, Referee, School, Skills, Sky } from './screens/youth'
import { l, t, useStore, type L } from './store'
import { Empty, Field, Page, setLookFor } from './ui'

export interface Feature { route: string; icon: string; name: L; sub: L; color: string; view: FC; only?: World[] }
export const GROUPS: { name: L; items: Feature[] }[] = [
  { name: ['Il mio cammino', 'My path'], items: [
    { route: 'sentiero', icon: 'path', name: ['Sentiero', 'Path'], sub: ['Le tappe, dal branco in poi', 'Your stages, from cubs onward'], color: C.r, view: Path },
    { route: 'diario', icon: 'diary', name: ['Diario', 'Journal'], sub: ['Ricordi e foto, solo tuoi', 'Memories and photos, yours alone'], color: C.b, view: Diary },
    { route: 'caccia', icon: 'paw', name: ['Libro di caccia', 'Hunting book'], sub: ['Giungla, prede, gioco di Kim', 'Jungle, finds, Kim’s game'], color: C.y, view: Hunt, only: ['branco', 'coca'] },
    { route: 'specialita', icon: 'badge', name: ['Specialità', 'Specialities'], sub: ['Tre mete e il distintivo prende colore', 'Three goals and the badge gains colour'], color: C.p, view: Badges, only: ['branco', 'reparto', 'coca'] },
    { route: 'route', icon: 'boot', name: ['Route e servizio', 'Route and service'], sub: ['Tappe, tempi, punto della strada', 'Stages, times, taking stock'], color: C.o, view: Road, only: ['strada', 'coca'] },
    { route: 'imprese', icon: 'idea', name: ['Imprese e progetti', 'Projects'], sub: ['Dal sogno alla festa, chi fa cosa', 'From dream to party, who does what'], color: C.g, view: Projects, only: ['reparto', 'strada', 'coca'] },
    { route: 'studio', icon: 'study', name: ['Scuola e scout', 'School and Scouts'], sub: ['Verifiche e uscite in un solo piano', 'Tests and outings in one plan'], color: C.s, view: School, only: ['reparto', 'strada'] },
    { route: 'competenze', icon: 'card', name: ['Cosa so fare', 'What I can do'], sub: ['Gli scout nel tuo curriculum', 'Scouting on your CV'], color: C.k, view: Skills, only: ['strada', 'coca'] }] },
  { name: ['Al sicuro', 'Staying safe'], items: [
    { route: 'emergenza', icon: 'sos', name: ['Emergenza', 'Emergency'], sub: ['112, dove sei, segnale di soccorso', '112, where you are, distress signal'], color: C.r, view: Sos },
    { route: 'soccorso', icon: 'aid', name: ['Primo soccorso', 'First aid'], sub: ['Otto situazioni tipiche', 'Eight common situations'], color: C.o, view: Aid },
    { route: 'meteo', icon: 'bolt', name: ['Meteo al campo', 'Camp weather'], sub: ['Sette giorni e che cosa fare', 'Seven days and what to do'], color: C.s, view: Meteo },
    { route: 'ascolto', icon: 'heart', name: ['Come stai?', 'How are you?'], sub: ['Nostalgia, prese in giro, ansia', 'Homesickness, teasing, worries'], color: C.p, view: Listen },
    { route: 'tutela', icon: 'shield', name: ['Crescere al sicuro', 'Growing up safe'], sub: ['Se un ragazzo ti confida qualcosa', 'If a young person confides in you'], color: C.b, view: Safeguard, only: ['coca'] },
    { route: 'casi', icon: 'knots', name: ['Situazioni difficili', 'Tricky situations'], sub: ['Che cosa fare subito, e dopo', 'What to do now, and later'], color: C.y, view: Cases, only: ['coca'] }] },
  { name: ['Insieme', 'Together'], items: [
    { route: 'gruppo', icon: 'people', name: ['Il mio gruppo', 'My group'], sub: ['Avvisi, persone, codici di invito', 'Notices, people, invite codes'], color: C.b, view: GroupPage },
    { route: 'calendario', icon: 'calendar', name: ['Calendario', 'Calendar'], sub: ['Quello della tua branca, uguale per tutti', 'Your section’s, the same for everyone'], color: C.g, view: Calendar },
    { route: 'gruppi', icon: 'groups', name: ['Sestiglie, squadriglie, pattuglie', 'Sixes, patrols, teams'], sub: ['Chi c’è e chi fa cosa', 'Who is in and who does what'], color: C.y, view: Groups },
    { route: 'servizi', icon: 'rota', name: ['Servizi a turno', 'Duty rota'], sub: ['Cucina, acqua, legna: girano da soli', 'Cooking, water, wood: it rotates itself'], color: C.s, view: Rota, only: ['reparto', 'strada', 'coca'] },
    { route: 'attivita', icon: 'flag', name: ['Attività', 'Activities'], sub: ['Schede pronte e le vostre', 'Ready-made sheets and yours'], color: C.o, view: Activities },
    { route: 'giochi', icon: 'game', name: ['Giochi', 'Games'], sub: ['Per età, luogo e tempo', 'By age, place and time'], color: C.r, view: Games },
    { route: 'arbitro', icon: 'whistle', name: ['Squadre e cronometro', 'Teams and timer'], sub: ['Mescola, fischia, segna i punti', 'Shuffle, whistle, keep score'], color: C.k, view: Referee },
    { route: 'canti', icon: 'song', name: ['Canzoniere', 'Songbook'], sub: ['Accordi, trasporto, scorrimento', 'Chords, transposing, auto-scroll'], color: C.p, view: Songbook },
    { route: 'notizie', icon: 'news', name: ['Notizie', 'News'], sub: ['AGESCI, CNGEI e dall’Europa', 'AGESCI, CNGEI and Europe'], color: C.b, view: News, only: ['reparto', 'strada', 'coca'] },
    { route: 'europa', icon: 'globe', name: ['Scout d’Europa', 'Scouts of Europe'], sub: ['Frasi in sei lingue, scambi', 'Phrases in six languages, exchanges'], color: C.g, view: Europe }] },
  { name: ['Fede', 'Faith'], items: [
    { route: 'messa', icon: 'candle', name: ['Messa', 'Mass'], sub: ['Domenica, letture, canti e lettori', 'Sunday, readings, songs and readers'], color: C.y, view: Mass },
    { route: 'catechesi', icon: 'book', name: ['Catechesi e preghiera', 'Faith and prayer'], sub: ['Otto incontri da vivere', 'Eight sessions to live'], color: C.b, view: Faith }] },
  { name: ['Il campo', 'Camp'], items: [
    { route: 'campo', icon: 'tent', name: ['Prepara il campo', 'Plan the camp'], sub: ['Scadenze, chi fa cosa, programma', 'Deadlines, who does what, programme'], color: C.g, view: Camp, only: ['coca'] },
    { route: 'menu', icon: 'plate', name: ['Menù e spesa', 'Menu and shopping'], sub: ['Piatti, allergeni, lista pronta', 'Dishes, allergens, ready list'], color: C.y, view: Menu, only: ['reparto', 'strada', 'coca'] },
    { route: 'moduli', icon: 'form', name: ['Moduli', 'Forms'], sub: ['Chi ha consegnato che cosa', 'Who has handed in what'], color: C.p, view: Forms, only: ['coca'] },
    { route: 'lettere', icon: 'letter', name: ['Messaggi alle famiglie', 'Messages to families'], sub: ['Un avviso in sette lingue', 'A notice in seven languages'], color: C.s, view: Letters, only: ['coca'] },
    { route: 'magazzino', icon: 'box', name: ['Magazzino', 'Equipment'], sub: ['Tende, prestiti, cose rotte', 'Tents, loans, broken things'], color: C.o, view: Store, only: ['reparto', 'strada', 'coca'] }] },
  { name: ['Co.Ca.', 'Leaders'], items: ([
    { route: 'riunioni', icon: 'list', name: ['Riunioni e presenze', 'Meetings and register'], sub: ['Scaletta con gli orari, chi c’era', 'Timed outline, who was there'], color: C.b, view: Unit, only: ['coca'] },
    { route: 'censimenti', icon: 'card', name: ['Censimenti', 'Census'], sub: ['Moduli, quote e scadenza', 'Forms, fees and deadline'], color: C.s, view: Census, only: ['coca'] },
    { route: 'cassa', icon: 'cash', name: ['Cassa', 'Accounts'], sub: ['Entrate, uscite, quota del campo', 'In, out, camp fee'], color: C.g, view: Cash, only: ['strada', 'coca'] },
    { route: 'autofinanziamenti', icon: 'fund', name: ['Autofinanziamenti', 'Fundraising'], sub: ['Quanto entra davvero', 'What you really make'], color: C.o, view: Funds, only: ['reparto', 'strada', 'coca'] }] as Feature[]) },
  { name: ['Tecnica', 'Scoutcraft'], items: [
    { route: 'nodi', icon: 'knot', name: ['Nodi', 'Knots'], sub: ['La corda si annoda mentre guardi', 'Watch the rope tie itself'], color: C.o, view: Knots },
    { route: 'messaggi', icon: 'signal', name: ['Messaggi', 'Messages'], sub: ['Morse, semaforo, cifrario', 'Morse, semaphore, cipher'], color: C.y, view: Messages },
    { route: 'tracce', icon: 'signs', name: ['Segni di pista', 'Trail signs'], sub: ['Nove segni e un quiz', 'Nine signs and a quiz'], color: C.g, view: Trail },
    { route: 'bussola', icon: 'compass', name: ['Bussola', 'Compass'], sub: ['Direzione, ritorno, passi doppi', 'Heading, return, paces'], color: C.b, view: Compass },
    { route: 'luce', icon: 'sun', name: ['Luce rimasta', 'Light left'], sub: ['Quanto manca al buio', 'How long until dark'], color: C.y, view: Light },
    { route: 'zaino', icon: 'bag', name: ['Zaino', 'Rucksack'], sub: ['Cosa portare e quanto pesa', 'What to bring, what it weighs'], color: C.p, view: Pack },
    { route: 'cambusa', icon: 'pot', name: ['Cambusa', 'Camp kitchen'], sub: ['Le dosi per tutto il campo', 'Quantities for the whole camp'], color: C.r, view: Kitchen, only: ['reparto', 'strada', 'coca'] },
    { route: 'cielo', icon: 'moon', name: ['Il cielo stasera', 'Tonight’s sky'], sub: ['Costellazioni e luna, senza rete', 'Constellations and moon, offline'], color: C.b, view: Sky },
    { route: 'misure', icon: 'ruler', name: ['Misurare a occhio', 'Measuring by eye'], sub: ['Alberi, fiumi, carta, pendenze', 'Trees, rivers, maps, slopes'], color: C.o, view: Measure }] },
]
export const ALL = GROUPS.flatMap(g => g.items)
export const visible = (w: World) => GROUPS.map(g => ({ ...g, items: g.items.filter(x => !x.only || x.only.includes(w)) })).filter(g => g.items.length)
export const MAIN: Record<World, string[]> = {
  branco: ['caccia', 'specialita', 'gruppi', 'canti', 'giochi', 'nodi', 'cielo', 'diario', 'ascolto'],
  reparto: ['gruppi', 'specialita', 'servizi', 'calendario', 'imprese', 'studio', 'canti', 'nodi', 'soccorso', 'ascolto'],
  strada: ['route', 'calendario', 'attivita', 'catechesi', 'imprese', 'studio', 'canti', 'autofinanziamenti', 'meteo', 'europa'],
  coca: ['riunioni', 'campo', 'calendario', 'attivita', 'cassa', 'censimenti', 'casi', 'meteo', 'lettere', 'messa'],
}
setLookFor(route => ALL.find(x => x.route === route))

const short = (f: Feature, world: World) => f.route === 'gruppi' ? { branco: t('Sestiglie', 'Sixes'), reparto: t('Squadriglie', 'Patrols'), strada: t('Pattuglie', 'Teams'), coca: t('Gruppi', 'Groups') }[world] : l(f.name).replace('Autofinanziamenti', 'Autofinan\u00adziamenti')
const Tile = ({ f, name, sub }: { f: Feature; name: string; sub?: boolean }) => <a className="tile blk" href={'#/' + f.route} style={{ '--c': f.color, '--on': on(f.color) } as CSSProperties}><Icon n={f.icon} s={56} /><b>{name}</b>{sub && <span>{l(f.sub)}</span>}</a>
export const Launcher = ({ world }: { world: World }) => { const { prefs } = useStore(); return <nav className="tiles" aria-label={t('Le tue sezioni', 'Your sections')}>{(prefs.shortcuts[world] ?? MAIN[world]).flatMap(r => ALL.find(f => f.route === r) ?? []).map(f => <Tile key={f.route} f={f} name={short(f, world)} />)}<a className="tile blk all" href="#/tutto" style={{ '--c': C.k, '--on': '#fff' } as CSSProperties}><Icon n="grid" s={56} /><b>{t('Tutto il resto', 'Everything else')}</b></a></nav> }
/** Quello che c'è dentro le sezioni: si cerca «vespa» e si arriva alla voce giusta. */
const plain = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
/** Le parole che la gente usa davvero, quando non sono nel titolo. */
const ALSO: Record<string, string> = {
  'soccorso/sangue': 'taglio emorragia cut bleeding', 'soccorso/caldo': 'insolazione svenuto disidratato sunstroke fainting', 'soccorso/freddo': 'ipotermia congelato hypothermia', 'soccorso/insetto': 'vespa ape calabrone zanzara allergia wasp bee hornet mosquito allergy', 'soccorso/storta': 'distorsione slogatura frattura gonfio sprain fracture', 'soccorso/zecca': 'morso zecche ticks', 'soccorso/vesciche': 'bolla bolle scarponi blisters', 'soccorso/fulmini': 'fulmine lampo tuono lightning',
  'ascolto/casa': 'nostalgia genitori piango homesick', 'ascolto/litigio': 'lite arrabbiato argument', 'ascolto/presa': 'bullismo escluso bullying excluded', 'ascolto/amico': 'triste suicidio autolesionismo sad self-harm', 'ascolto/adulto': 'abuso molestie segreto paura abuse secret scared', 'ascolto/ansia': 'panico paura agitato panic worried', 'ascolto/smettere': 'lasciare gli scout abbandonare quit',
  'casi/nostalgia': 'homesick', 'casi/esclusione': 'bullismo bullying', 'casi/movimento': 'adhd iperattivo', 'casi/imprevisti': 'autismo autistico autism', 'casi/disabilita': 'carrozzina disabile wheelchair disability', 'casi/soldi': 'quota povertà fee', 'casi/fede': 'musulmano halal religione muslim religion', 'casi/telefono': 'cellulare smartphone', 'casi/sostanze': 'droga sigarette svapo drugs vaping', 'casi/stanco': 'burnout stress',
  'cielo/orsa': 'orsa maggiore ursa major big dipper', 'cielo/polare': 'orsa minore stella polare nord ursa minor north star',
}
const inside = () => [
  ...AID.map(x => ({ r: 'soccorso', id: x.id, n: l(x.title), b: x.steps.map(l).join(' ') })), ...LISTEN.map(x => ({ r: 'ascolto', id: x.id, n: l(x.title), b: x.steps.map(l).join(' ') })), ...CASES.map(x => ({ r: 'casi', id: x.id, n: l(x.title), b: [...x.now, ...x.then].map(l).join(' ') })),
  ...GAMES.map(x => ({ r: 'giochi', id: x.id, n: l(x.name), b: l(x.how) + l(x.kit) })), ...KNOTS.map(x => ({ r: 'nodi', id: x.id, n: l(x.name), b: l(x.use) })), ...DISHES.map(x => ({ r: 'menu', id: x.id, n: l(x.name), b: l(x.how) })), ...SKY.map(x => ({ r: 'cielo', id: x.id, n: l(x.name), b: l(x.tip) })),
  ...[...SONGS, ...MORE_SONGS].map(x => ({ r: 'canti', id: x.id, n: x.title, b: x.body.replace(/\[[^\]]*\]/g, '') })), ...ACTIVITIES.map(x => ({ r: 'attivita', id: '', n: l(x.title), b: l(x.aim) + l(x.how) })), ...CATECHESIS.map(x => ({ r: 'catechesi', id: '', n: l(x.title), b: l(x.idea) + l(x.doing) })), ...PRAYERS.map(x => ({ r: 'catechesi', id: '', n: x.title, b: x.body })),
].map(x => ({ ...x, n1: plain(x.n), b1: plain(x.b + ' ' + (ALSO[x.r + '/' + x.id] ?? '')) }))
export function Everything({ world }: { world: World }) {
  const [q, setQ] = useState(''), [all, setAll] = useState(false)
  const n = plain, book = useMemo(inside, [t('it', 'en')]), words = n(q).split(/\s+/).filter(x => x.length > 1).map(x => x.length > 4 ? x.replace(/[aeiou]$|es$|s$/, '') : x), mine = new Set(visible(world).flatMap(g => g.items.map(f => f.route)))
  const hits = words.join('').length < 3 ? [] : book.filter(x => mine.has(x.r)).map(x => ({ x, s: words.every(w => x.n1.includes(w)) ? 0 : words.every(w => (x.n1 + ' ' + x.b1).includes(w)) ? 1 : 2 })).filter(y => y.s < 2).sort((a, b) => a.s - b.s).slice(0, 14)
  const groups = (all || q ? GROUPS : visible(world)).map(g => ({ ...g, items: g.items.filter(f => !q || n(l(f.name) + ' ' + l(f.sub)).includes(n(q.trim()))) })).filter(g => g.items.length)
  return <Page title={t('Tutto', 'Everything')} lead={t('Ogni sezione di Passo, in ordine.', 'Every section of Passo, in order.')} icon="grid">
    <div className="find"><Field label={t('Che cosa ti serve?', 'What do you need?')}><input type="search" placeholder={t('vespa, bandiera, gassa…', 'wasp, flag, bowline…')} value={q} onChange={e => setQ(e.target.value)} /></Field></div>
    {hits.length > 0 && <section className="shelf"><h2>{t('Dentro le sezioni', 'Inside the sections')}</h2><ul className="hits">{hits.map(({ x }) => { const f = ALL.find(y => y.route === x.r)!; return <li key={x.r + x.id + x.n}><a href={`#/${x.r}${x.id && '/' + x.id}`}><i className="blk" style={{ '--c': f.color, '--on': on(f.color) } as CSSProperties}><Icon n={f.icon} s={26} /></i><b>{x.n}</b><span>{l(f.name)}</span></a></li> })}</ul></section>}
    {groups.map(g => <section key={g.name[0]} className="shelf"><h2>{l(g.name)}</h2><div className="tiles">{g.items.map(f => <Tile key={f.route} f={f} name={short({ ...f, route: '' }, world)} sub />)}</div></section>)}
    {!groups.length && !hits.length && <Empty>{t('Non trovo niente. Prova con una parola più semplice.', 'Nothing found. Try a simpler word.')}</Empty>}
    {world !== 'coca' && !q && <button className="btn ghost" onClick={() => setAll(!all)}>{all ? t('Mostra solo la mia branca', 'Show only my section') : t('Mostra anche quelle delle altre branche', 'Show other sections’ tools too')}</button>}
  </Page>
}
