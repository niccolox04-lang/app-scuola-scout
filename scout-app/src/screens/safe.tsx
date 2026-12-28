import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { C, on } from '../art'
import { alarms, dms, severe, type Alarm, type WDay } from '../calc'
import { AFTER, CASES, DISCLOSURE, LINES, LISTEN, PARENTS, RULES } from '../data/care'
import { Icon } from '../icons'
import { day, plus } from '../logic'
import { fmtDate, get, l, locale, set, t, today, useStore, type L, type Weather } from '../store'
import { Empty, Field, Page, Tabs, copy, locate, say, share, useOpen, worldOf } from '../ui'

const paint = (c: string) => ({ '--c': c, '--on': on(c) }) as CSSProperties
const Out = ({ href, children }: { href: string; children: string }) => <a className="link" href={href} target="_blank" rel="noopener noreferrer">{children}</a>

/* ---------- Emergenza ---------- */
/** Sei segnali al minuto, poi un minuto di pausa: il richiamo riconosciuto in montagna. */
function Signal() {
  const [go, setGo] = useState(false), [lit, setLit] = useState(false), [n, setN] = useState(0)
  useEffect(() => {
    if (!go) return
    const ctx = new AudioContext(); let lock: { release: () => Promise<void> } | undefined, off = false, sec = 0
    const nav = navigator as Navigator & { wakeLock?: { request: (k: 'screen') => Promise<{ release: () => Promise<void> }> } }
    nav.wakeLock?.request('screen').then(x => { if (off) void x.release(); else lock = x }).catch(() => {})
    const beat = () => {
      if (sec % 120 < 60 && sec % 10 === 0) {
        const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'square'; o.frequency.value = 2900; g.gain.value = .5; o.connect(g).connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 1.6)
        setLit(true); setTimeout(() => setLit(false), 1600); setN(sec % 120 / 10 + 1)
      } else if (sec % 120 === 60) setN(0)
      sec++
    }
    beat(); const i = setInterval(beat, 1000)
    return () => { off = true; clearInterval(i); void ctx.close(); void lock?.release().catch(() => {}); setLit(false); setN(0) }
  }, [go])
  return <section className={lit ? 'signal lit-on' : 'signal'}><h2>{t('Fatti trovare', 'Be found')}</h2><p>{t('Suono e luce sei volte in un minuto, poi un minuto di silenzio, e da capo. Chi ha capito risponde con tre segnali. Vale anche con il fischietto o la torcia.', 'Sound and light six times in a minute, then a minute of silence, and again. Whoever understands replies with three. Works with a whistle or torch too.')}</p>
    <button className="btn big" aria-pressed={go} onClick={() => setGo(!go)}>{go ? t('Ferma il segnale', 'Stop signal') : t('Avvia il segnale', 'Start signal')}</button>{go && <p role="status"><b>{n ? t(`Segnale ${n} di 6`, `Signal ${n} of 6`) : t('Pausa: ascolta se qualcuno risponde', 'Pause: listen for a reply')}</b></p>}</section>
}
const Heli = ({ yes }: { yes?: boolean }) => <svg viewBox="0 0 120 130" className="heli" aria-hidden="true"><g fill="none" stroke="currentColor" strokeWidth="13" strokeLinecap="round"><path d={yes ? 'M60 62 24 18M60 62 96 18' : 'M60 62 24 18M60 62 92 104'} /><path d="M60 58V92M60 92 44 124M60 92 76 124" /></g><circle cx="60" cy="30" r="13" fill="currentColor" /></svg>

export function Sos() {
  const s = useStore(), chief = ['strada', 'coca'].includes(worldOf()), agesci = s.profile?.assoc === 'agesci'
  const [tab, setTab] = useState<'ora' | 'dopo'>('ora'), [pos, setPos] = useState<{ lat: number; lon: number; at: string } | null>(null), [busy, setBusy] = useState(false)
  const find = async () => { setBusy(true); try { const p = await locate(); setPos({ ...p, at: new Date().toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }) }) } catch { say(t('Posizione non disponibile. Descrivi sentiero, cartelli e punti visibili.', 'Location unavailable. Describe the trail, signs and landmarks.')) } finally { setBusy(false) } }
  const flat = pos && `${pos.lat.toFixed(5)}, ${pos.lon.toFixed(5)}`
  const inc = s.incident, due = inc.date && plus(inc.date, 30), left = due ? Math.round((day(due).getTime() - day(today()).getTime()) / 86400000) : 0
  const say112: [L, L][] = [[['Dove', 'Where'], ['Comune, sentiero, coordinate qui sopra', 'Town, trail, the coordinates above']], [['Che cosa', 'What'], ['Caduta, malore, incendio, persona dispersa', 'Fall, illness, fire, missing person']], [['Quanti', 'How many'], ['Persone coinvolte ed età', 'People involved and their age']], [['Come stanno', 'Condition'], ['Rispondono? Respirano? Sanguinano?', 'Responding? Breathing? Bleeding?']], [['Tu', 'You'], ['Nome e numero da cui chiami', 'Your name and number']]]
  return <Page title={t('Emergenza', 'Emergency')} lead={t('Funziona anche senza rete dati. Se puoi chiamare, chiama.', 'Works without mobile data. If you can call, call.')}>
    {chief && <Tabs label={t('Quando', 'When')} value={tab} onChange={setTab} items={[['ora', t('Adesso', 'Now')], ['dopo', t('Dopo un incidente', 'After an incident')]]} />}
    {tab === 'ora' ? <>
      <div className="sos"><a href="tel:112">{t('Chiama il 112', 'Call 112')}</a><div><p><b>{t('Vale in tutta l’Unione Europea, nel Regno Unito e in Svizzera. Non chiudere per primo.', 'Works across the European Union, the UK and Switzerland. Don’t hang up first.')}</b></p>
        {pos ? <><output className="code">{flat}<br /><small>{dms(pos.lat, 'N', 'S')}, {dms(pos.lon, 'E', t('O', 'W'))}<br />{t(`Letta alle ${pos.at}`, `Read at ${pos.at}`)}</small></output><div className="row"><button className="btn ghost" onClick={() => share(t('Dove sono', 'Where I am'), t(`Sono qui: ${flat} (${pos.at}). https://www.openstreetmap.org/?mlat=${pos.lat.toFixed(5)}&mlon=${pos.lon.toFixed(5)}#map=16/${pos.lat.toFixed(5)}/${pos.lon.toFixed(5)}`, `I am here: ${flat} (${pos.at}). https://www.openstreetmap.org/?mlat=${pos.lat.toFixed(5)}&mlon=${pos.lon.toFixed(5)}#map=16/${pos.lat.toFixed(5)}/${pos.lon.toFixed(5)}`))}>{t('Manda la posizione', 'Send location')}</button><button className="btn ghost" onClick={find}>{t('Rileggi', 'Read again')}</button></div></>
          : <button className="btn ghost" disabled={busy} onClick={find}>{busy ? t('Cerco il segnale…', 'Finding you…') : t('Mostra dove sono', 'Show where I am')}</button>}</div></div>
      <section className="block"><h2>{t('Che cosa dire', 'What to say')}</h2><dl className="tell">{say112.map(([a, b]) => <div key={a[0]}><dt>{l(a)}</dt><dd>{l(b)}</dd></div>)}</dl></section>
      <Signal />
      <section className="block"><h2>{t('Se arriva l’elicottero', 'If the helicopter comes')}</h2><div className="helis"><figure><Heli yes /><figcaption><b>{t('Sì, serve aiuto', 'Yes, we need help')}</b><span>{t('Braccia a Y', 'Arms in a Y')}</span></figcaption></figure><figure><Heli /><figcaption><b>{t('No, tutto bene', 'No, all fine')}</b><span>{t('Un braccio su e uno giù', 'One arm up, one down')}</span></figcaption></figure></div><p>{t('Resta fermo, non correre verso il velivolo, blocca teli e tende.', 'Stay still, do not run towards it, secure tarps and tents.')}</p></section>
      <div className="row"><a className="btn" href="#/soccorso">{t('Primo soccorso', 'First aid')}</a><a className="btn ghost" href="#/ascolto">{t('Ho bisogno di parlare con qualcuno', 'I need to talk to someone')}</a></div>
      <p className="small">{t('In Italia l’app gratuita 112 Where ARE U manda la posizione ai soccorsi mentre chiami: funziona nelle regioni che l’hanno attivata. Installala prima di partire.', 'In Italy the free app 112 Where ARE U sends your position while you call, in the regions that support it. Install it before you leave.')}</p>
    </> : <>
      <p className="lead">{t('Con i ragazzi al sicuro, una cosa alla volta. Qui non scrivere nomi né dati sanitari.', 'With everyone safe, one thing at a time. Do not write names or health data here.')}</p>
      <div className="cols"><Field label={t('Giorno dell’incidente', 'Date of the incident')}><input type="date" max={today()} value={inc.date} onChange={e => set({ incident: { ...inc, date: e.target.value } })} /></Field></div>
      {inc.date && agesci && <section className="call blk" style={paint(left < 7 ? C.r : C.y)}><div><h2>{left >= 0 ? t(`Denuncia entro il ${fmtDate(due)}`, `Claim by ${fmtDate(due)}`) : t('I 30 giorni sono passati', 'The 30 days have passed')}</h2><p>{left >= 0 ? t(`Mancano ${left} giorni. Falla appena hai il verbale del pronto soccorso.`, `${left} days left. Send it as soon as you have the hospital report.`) : t('Senti subito l’assicurazione: il termine può partire da quando lo hai saputo.', 'Contact the insurer now: the term may run from when you found out.')}</p></div><a className="btn" href="https://www.marshaffinity.it/agesci" target="_blank" rel="noopener noreferrer">{t('Apri le denunce AGESCI', 'Open AGESCI claims')}</a></section>}
      <ul className="checklist">{AFTER.map(x => <li key={x.id}><label><input type="checkbox" checked={inc.done.includes(x.id)} onChange={e => set({ incident: { ...inc, done: e.target.checked ? [...inc.done, x.id] : inc.done.filter(y => y !== x.id) } })} /><span>{l(x.text)}</span></label></li>)}</ul>
      <p className="small">{agesci ? t('I 30 giorni vengono dalle guide AGESCI e Marsh fino al 2025: controlla la polizza di quest’anno o chiedi al capo gruppo.', 'The 30 days come from AGESCI and Marsh guides up to 2025: check this year’s policy or ask your group leader.') : t('Ogni associazione ha la sua polizza e i suoi tempi: chiedili prima di partire.', 'Every association has its own policy and deadlines: ask before you leave.')}</p>
      {(inc.date || inc.done.length > 0) && <button className="btn ghost" onClick={() => { const before = get().incident; set({ incident: { date: '', done: [] } }); say(t('Pagina svuotata', 'Page cleared'), { incident: before }) }}>{t('Svuota questa pagina', 'Clear this page')}</button>}
    </>}
  </Page>
}

/* ---------- Meteo ---------- */
const SAY: Record<Alarm, L> = {
  storm: ['Temporali. Niente creste, fiumi o bivacchi: decidi ora qual è l’edificio dove vi riparate.', 'Thunderstorms. No ridges, rivers or bivouacs: decide now which building you will shelter in.'],
  wind2: ['Raffiche molto forti. Non si dorme in tenda e non si sta sotto gli alberi.', 'Very strong gusts. Do not sleep in tents or stay under trees.'], wind1: ['Vento forte. Controlla picchetti e tiranti, smonta i teli.', 'Strong wind. Check pegs and guy lines, take tarps down.'],
  rain: ['Pioggia abbondante. Tende lontano da fossi e torrenti, piano al coperto.', 'Heavy rain. Tents away from ditches and streams, indoor plan ready.'], snow: ['Neve. Accorcia il percorso e parti presto.', 'Snow. Shorten the route and start early.'],
  heat2: ['Caldo pericoloso. Attività solo al mattino presto e la sera, ombra e acqua per tutti.', 'Dangerous heat. Activities only early and in the evening, shade and water for all.'], heat1: ['Molto caldo. Fermi all’ombra nelle ore centrali, bere spesso.', 'Very hot. Stay in the shade at midday, drink often.'],
  cold: ['Notte fredda. Strato in più, cappello, un materassino isolante per tutti.', 'Cold night. Extra layer, hat, an insulating mat for everyone.'], uv: ['Sole forte. Cappello e crema prima di uscire.', 'Strong sun. Hat and sunscreen before heading out.'],
}
const sky = (c: number): { n: string; t: L } => c >= 95 ? { n: 'bolt', t: ['temporali', 'thunderstorms'] } : [71, 73, 75, 77, 85, 86].includes(c) ? { n: 'snow', t: ['neve', 'snow'] } : c >= 51 ? { n: 'rain', t: c >= 80 ? ['rovesci', 'showers'] : c <= 57 ? ['pioviggine', 'drizzle'] : ['pioggia', 'rain'] } : c >= 45 ? { n: 'cloud', t: ['nebbia', 'fog'] } : c >= 3 ? { n: 'cloud', t: ['coperto', 'overcast'] } : c === 2 ? { n: 'cloud', t: ['poco nuvoloso', 'partly cloudy'] } : { n: 'sunny', t: ['sereno', 'clear'] }
interface Spot { name: string; latitude: number; longitude: number; admin1?: string; country?: string }
async function forecast(place: string, lat: number, lon: number): Promise<Weather> {
  const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(2)}&longitude=${lon.toFixed(2)}&daily=weather_code,temperature_2m_max,temperature_2m_min,apparent_temperature_max,precipitation_sum,precipitation_probability_max,wind_gusts_10m_max,uv_index_max&hourly=weather_code,temperature_2m,precipitation_probability,wind_gusts_10m&timezone=auto&forecast_days=7`, { signal: AbortSignal.timeout(12000), credentials: 'omit', referrerPolicy: 'no-referrer' })
  if (!r.ok) throw new Error(String(r.status))
  const { daily: d, hourly: h } = await r.json(), num = (x: unknown) => Number(x) || 0
  const days: WDay[] = d.time.map((date: string, i: number) => ({ date, code: num(d.weather_code[i]), max: num(d.temperature_2m_max[i]), min: num(d.temperature_2m_min[i]), feels: num(d.apparent_temperature_max[i]), rain: num(d.precipitation_sum[i]), chance: num(d.precipitation_probability_max[i]), gust: num(d.wind_gusts_10m_max[i]), uv: num(d.uv_index_max[i]) }))
  return { at: Date.now(), place, lat, lon, days, hours: h.time.map((x: string, i: number) => ({ t: x, code: num(h.weather_code[i]), temp: num(h.temperature_2m[i]), chance: num(h.precipitation_probability[i]), gust: num(h.wind_gusts_10m[i]) })) }
}
export function Meteo() {
  const { weather: w, place } = useStore(), [q, setQ] = useState(''), [spots, setSpots] = useState<Spot[] | null>(null), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [sel, setSel] = useState('')
  const load = async (name: string, lat: number, lon: number) => { setBusy(true); setErr(''); setSpots(null); try { set({ weather: await forecast(name, lat, lon) }); setSel('') } catch { setErr(t('Non riesco a leggere le previsioni. Controlla la rete e riprova.', 'I can’t read the forecast. Check your connection and try again.')) } finally { setBusy(false) } }
  const old = w ? Math.round((Date.now() - w.at) / 3600000) : 0
  useEffect(() => { if (w && old >= 1) void load(w.place, w.lat, w.lon) }, []) // chi l'ha già chiesto una volta trova i dati freschi
  const search = async () => { if (q.trim().length < 2) return; setBusy(true); setErr(''); try { const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q.trim())}&count=6&language=${get().lang}`, { signal: AbortSignal.timeout(12000), credentials: 'omit', referrerPolicy: 'no-referrer' }); setSpots((await r.json()).results ?? []) } catch { setErr(t('Non riesco a cercare. Controlla la rete e riprova.', 'I can’t search. Check your connection and try again.')) } finally { setBusy(false) } }
  const days = w?.days.filter(d => d.date >= today()) ?? [], cur = days.find(d => d.date === sel) ?? days[0], warn = cur ? alarms(cur) : [], lev = severe(warn)
  const hours = w && cur ? w.hours.filter(h => h.t.startsWith(cur.date) && Number(h.t.slice(11, 13)) % 3 === 0) : []
  const name = (d: string) => d === today() ? t('Oggi', 'Today') : d === plus(today(), 1) ? t('Domani', 'Tomorrow') : day(d).toLocaleDateString(locale(), { weekday: 'long' })
  return <Page title={t('Meteo al campo', 'Camp weather')} lead={t('Le previsioni lette da chi dorme in tenda.', 'The forecast, read by someone who sleeps in a tent.')}>
    <form className="inline" onSubmit={e => { e.preventDefault(); void search() }}><Field label={t('Dove', 'Where')}><input type="search" value={q} maxLength={60} placeholder={w?.place ?? place?.name ?? 'Sestola'} onChange={e => setQ(e.target.value)} /></Field><button className="btn" disabled={busy}>{busy ? t('Un attimo…', 'One moment…') : t('Cerca', 'Search')}</button>{place && !w && <button type="button" className="btn ghost" disabled={busy} onClick={() => load(place.name, place.lat, place.lon)}>{place.name}</button>}</form>
    {err && <p className="err" role="alert">{err}</p>}
    {spots && (spots.length ? <ul className="rows">{spots.map((x, i) => <li key={i}><button className="row-open" onClick={() => { setQ(''); void load(x.name, x.latitude, x.longitude) }}><b>{x.name}</b><span>{[x.admin1, x.country].filter(Boolean).join(', ')}</span></button></li>)}</ul> : <Empty>{t('Nessun posto con questo nome. Prova con il Comune.', 'No place with that name. Try the nearest town.')}</Empty>)}
    {!w && !spots && <Empty>{t('Scrivi il Comune del campo. La ricerca va a Open-Meteo, che riceve solo il nome del posto e le sue coordinate.', 'Type the town near your camp. The search goes to Open-Meteo, which only receives the place and its coordinates.')}</Empty>}
    {w && !spots && (cur ? <>
      {old >= 3 && <p className="note-line">{t(`Previsioni di ${old} ore fa: senza rete vedi l’ultima copia.`, `Forecast from ${old} hours ago: offline you see the last copy.`)}</p>}
      <section className="wx blk" style={paint(lev === 2 ? C.r : lev === 1 ? C.y : C.g)}><div><p>{w.place}, {name(cur.date).toLowerCase()}</p><h2>{Math.round(cur.min)}°–{Math.round(cur.max)}°</h2><p><b>{l(sky(cur.code).t)}</b>, {t(`pioggia ${Math.round(cur.rain)} mm (${cur.chance}%), raffiche ${Math.round(cur.gust)} km/h`, `rain ${Math.round(cur.rain)} mm (${cur.chance}%), gusts ${Math.round(cur.gust)} km/h`)}</p></div><Icon n={sky(cur.code).n} s={170} /></section>
      <section className="block"><h2>{warn.length ? t('Che cosa fare', 'What to do') : t('Nessun motivo per restare in sede', 'No reason to stay indoors')}</h2>{warn.length ? <ul className="big-list">{warn.map(a => <li key={a}>{l(SAY[a])}</li>)}</ul> : <p>{t('Porta comunque la giacca impermeabile.', 'Bring your waterproof anyway.')}</p>}</section>
      <div className="wx-days" role="group" aria-label={t('Giorni', 'Days')}>{days.map(d => { const v = severe(alarms(d)); return <button key={d.date} aria-pressed={d.date === cur.date} onClick={() => setSel(d.date)}><b>{name(d.date)}</b><Icon n={sky(d.code).n} s={40} /><span>{Math.round(d.min)}°–{Math.round(d.max)}°</span>{v > 0 && <em style={paint(v === 2 ? C.r : C.y)}>{v === 2 ? t('pericolo', 'danger') : t('attenzione', 'caution')}</em>}</button> })}</div>
      <div className="scroll"><table className="shop wx-hours"><thead><tr><th>{t('Ora', 'Hour')}</th><th>{t('Cielo', 'Sky')}</th><th>°C</th><th>{t('Pioggia', 'Rain')}</th><th>{t('Raffiche', 'Gusts')}</th></tr></thead><tbody>{hours.map(h => <tr key={h.t}><th>{h.t.slice(11)}</th><td>{l(sky(h.code).t)}</td><td>{Math.round(h.temp)}</td><td>{h.chance}%</td><td>{Math.round(h.gust)} km/h</td></tr>)}</tbody></table></div>
    </> : <Empty>{t('Questa copia è troppo vecchia. Cerca di nuovo il posto.', 'This copy is too old. Search the place again.')}</Empty>)}
    <p className="small">{t('I consigli seguono soglie prudenti scelte da Passo. Per decidere guarda sempre le allerte ufficiali.', 'The advice follows cautious thresholds chosen by Passo. Always check official warnings before deciding.')} <Out href="https://www.protezionecivile.gov.it/">Protezione Civile</Out> <Out href="https://meteoalarm.org/">Meteoalarm</Out> {t('Dati:', 'Data:')} <Out href="https://open-meteo.com/">Open-Meteo.com (CC BY 4.0)</Out></p>
  </Page>
}

/* ---------- Ascolto ---------- */
function Breathe() {
  const [on, setOn] = useState(false), [inn, setIn] = useState(true), timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => { if (!on) return; timer.current = setTimeout(() => setIn(!inn), inn ? 4000 : 6000); return () => clearTimeout(timer.current) }, [on, inn])
  return <section className={`breathe blk ${on ? inn ? 'in' : 'out' : ''}`} style={paint(C.s)}><i aria-hidden="true" /><div><h2>{on ? inn ? t('Dentro', 'In') : t('Fuori', 'Out') : t('Respira con me', 'Breathe with me')}</h2><p>{t('Quattro secondi dentro, sei fuori. Due minuti bastano.', 'Four seconds in, six out. Two minutes is enough.')}</p><button className="btn" aria-pressed={on} onClick={() => { setIn(true); setOn(!on) }}>{on ? t('Basta così', 'That’s enough') : t('Comincia', 'Start')}</button></div></section>
}
export function Listen() {
  const s = useStore(), italy = ['agesci', 'cngei'].includes(s.profile?.assoc ?? ''), [tab, setTab] = useState<'io' | 'casa'>('io'); useOpen()
  return <Page title={t('Come stai?', 'How are you?')} lead={t('Qualcosa pesa? Parti da qui. Passo non registra quello che apri.', 'Something on your mind? Start here. Passo does not record what you open.')}>
    <Tabs label={t('Per chi', 'For whom')} value={tab} onChange={setTab} items={[['io', t('Per me', 'For me')], ['casa', t('Per i genitori', 'For parents')]]} />
    {tab === 'io' ? <>
      <div className="numbers">{LINES.filter(x => italy || !x.it).map(x => <a key={x.n} className="blk" href={'tel:' + x.tel} style={paint(x.n === '112' ? C.r : x.n === '114' ? C.o : C.b)}><b>{x.n}</b><h3>{l(x.name)}</h3><p>{l(x.when)}</p></a>)}</div>
      <div className="lines">{LISTEN.map(a => <details key={a.id} id={'v-' + a.id}><summary><b>{l(a.title)}</b></summary><ol className="steps">{a.steps.map((x, i) => <li key={i}>{l(x)}</li>)}</ol><p className="alarm">{l(a.tell)}</p></details>)}</div>
      <Breathe />
      <p className="small">{t('Sono consigli tra scout, non una cura. Numeri controllati a dicembre 2026; il 116 111 risponde in quasi tutti i Paesi dell’Unione, con orari diversi.', 'This is advice between Scouts, not treatment. Numbers checked in December 2026; 116 111 answers in most EU countries, with varying hours.')}</p>
    </> : <div className="trio">{PARENTS.map(p => <section key={p.title[0]}><h2>{l(p.title)}</h2><ul className="big-list">{p.items.map((x, i) => <li key={i}>{l(x)}</li>)}</ul></section>)}</div>}
  </Page>
}

/* ---------- Tutela e casi difficili ---------- */
export function Safeguard() {
  const s = useStore(), agesci = s.profile?.assoc === 'agesci'
  return <Page title={t('Crescere al sicuro', 'Growing up safe')} lead={t('Che cosa fare quando un ragazzo ti confida qualcosa di grave.', 'What to do when a young person tells you something serious.')}>
    <ol className="six">{DISCLOSURE.map((x, i) => <li key={i} className="blk" style={paint([C.y, C.p, C.r, C.s, C.g, C.k][i])}><b>{i + 1}</b><h2>{l(x.title)}</h2><p>{l(x.text)}</p></li>)}</ol>
    <section className="block"><h2>{t('A chi rivolgersi', 'Who to contact')}</h2><ul className="rows"><li><b>{t('Pericolo adesso', 'Danger now')}</b><a className="btn small-btn" href="tel:112">112</a></li>{['agesci', 'cngei'].includes(s.profile?.assoc ?? '') && <li><b>{t('Emergenza infanzia', 'Children’s emergency')}<small>{t('Anche per un consiglio su come segnalare', 'Also for advice on reporting')}</small></b><a className="btn small-btn" href="tel:114">114</a></li>}
      {agesci && <li><b>{t('AGESCI, Crescere protetti', 'AGESCI safeguarding')}<small>crescereprotetti@agesci.it</small></b><button className="btn ghost small-btn" onClick={() => copy('crescereprotetti@agesci.it')}>{t('Copia l’indirizzo', 'Copy address')}</button><Out href="https://www.agesci.it/minori/">{t('Leggi la policy', 'Read the policy')}</Out></li>}{!agesci && <li><b>{t('La tua associazione', 'Your association')}<small>{t('Cerca il referente «Safe from Harm» e tieni il suo contatto su carta', 'Find the “Safe from Harm” contact and keep it on paper')}</small></b><Out href="https://www.scout.org/safefromharm">Safe from Harm (WOSM)</Out></li>}</ul></section>
    <section className="block"><h2>{t('Le abitudini che proteggono tutti', 'Habits that protect everyone')}</h2><ul className="big-list">{RULES.map((x, i) => <li key={i}>{l(x)}</li>)}</ul><button className="btn ghost" onClick={() => copy(RULES.map(x => '– ' + l(x)).join('\n'), t('Copiate: parlatene in staff', 'Copied: talk them over with your team'))}>{t('Copia per lo staff', 'Copy for your team')}</button></section>
    <p className="small">{t('Un promemoria, non un protocollo: valgono sempre le regole della tua associazione e la legge del tuo Paese.', 'A reminder, not a protocol: your association’s rules and your country’s law always come first.')}</p>
  </Page>
}
export function Cases() {
  useOpen()
  return <Page title={t('Situazioni difficili', 'Tricky situations')} lead={t('Che cosa fare subito, che cosa dopo, e che cosa evitare.', 'What to do now, what later, and what to avoid.')}>
    <div className="lines">{CASES.map(c => <details key={c.id} id={'v-' + c.id}><summary><b>{l(c.title)}</b></summary><div className="case"><div><h3>{t('Subito', 'Now')}</h3><ul>{c.now.map((x, i) => <li key={i}>{l(x)}</li>)}</ul></div><div><h3>{t('Nei giorni dopo', 'In the days after')}</h3><ul>{c.then.map((x, i) => <li key={i}>{l(x)}</li>)}</ul></div><div className="no"><h3>{t('Da evitare', 'Avoid')}</h3><p>{l(c.avoid)}</p></div></div></details>)}</div>
    <p className="small">{t('Spunti nati dall’esperienza educativa. Se temi un maltrattamento o un pericolo, vai a', 'Ideas from educational practice. If you fear abuse or danger, go to')} <a href="#/tutela">{t('Crescere al sicuro', 'Growing up safe')}</a>.</p>
  </Page>
}
