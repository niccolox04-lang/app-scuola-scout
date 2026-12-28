import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AID, FOOD, GAMES, PACKS } from '../data/content'
import { anySection } from '../data/sections'
import { Icon } from '../icons'
import { KNOTS, crossings, smooth, type Knot, type P } from '../knots'
import { SEMAPHORE, backAzimuth, caesar, fromMorse, hm, plain, sunTimes, toMorse } from '../lib'
import { get, l, locale, set, t, uid, useStore, type L } from '../store'
import { Empty, Field, IconBtn, Num, Page, Tabs, locate, say, useOpen, useRoute } from '../ui'

/* ---------- Nodi ---------- */
const d = (p: P[]) => p.length > 1 ? 'M' + p.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L') : ''
const Rope = ({ p, c, patch }: { p: P[]; c: number; patch?: boolean }) => <g className={'rope r' + c}><path className="o" d={d(patch ? p.slice(2, -2) : p)} strokeLinecap={patch ? 'butt' : 'round'} /><path className="f" d={d(p)} strokeLinecap={patch ? 'butt' : 'round'} /><path className="w" d={d(p)} /></g>
function KnotArt({ k, upTo }: { k: Knot; upTo: number }) {
  const m = useMemo(() => {
    if (!k.strands) return null
    const s = k.strands.map(x => smooth(x)); const flat = s.flat()
    return { s, flat, x: crossings(s, k.order!), len: flat.length }
  }, [k])
  if (!m) {
    const parts: P[][] = [[[120, 200], [120, 72]], [[96, 130], [205, 72]], [[172, 130], [172, 0]]]
    const each = parts.map((p, i) => { const u = Math.max(0, Math.min(1, upTo * 3 - i)); return u ? [p[0], [p[0][0] + (p[1][0] - p[0][0]) * u, p[0][1] + (p[1][1] - p[0][1]) * u] as P] : [] })
    return <svg viewBox="0 0 300 200" className="knot"><rect className="pole" x="0" y="76" width="300" height="50" rx="6" />{[0, 2, 1].map(i => <Rope key={i} p={each[i]} c={0} />)}</svg>
  }
  const cut = Math.round(upTo * m.len)
  let from = 0
  return (
    <svg viewBox={k.id === 'gassa' ? '-14 -14 328 300' : '-14 -4 328 220'} className="knot">
      {m.s.map((p, i) => { const a = from; from += p.length; return <Rope key={i} p={p.slice(0, Math.max(0, cut - a))} c={i} /> })}
      {m.x.filter(x => x.at[1] < cut - 1).map((x, i) => {
        let a = 0, c = 0; while (x.over >= a + m.s[c].length) a += m.s[c++].length
        const at = x.over - a, line = m.s[c]; let lo = at, hi = at, w = 0
        while (lo > 0 && w < 19) { w += Math.hypot(line[lo][0] - line[lo - 1][0], line[lo][1] - line[lo - 1][1]); lo-- }
        w = 0; while (hi < Math.min(line.length, cut - a) - 1 && w < 19) { w += Math.hypot(line[hi][0] - line[hi + 1][0], line[hi][1] - line[hi + 1][1]); hi++ }
        return <Rope key={'x' + i} p={line.slice(lo, hi + 1)} c={c} patch />
      })}
    </svg>
  )
}
export function Knots() {
  const want = useRoute().split('/')[1], [id, setId] = useState(KNOTS.find(x => x.id === want)?.id ?? KNOTS[0].id)
  const [pos, setPos] = useState(1)
  const [run, setRun] = useState(false)
  const k = KNOTS.find(x => x.id === id)!
  useEffect(() => { if (!run) return; const i = setInterval(() => setPos(p => { if (p >= 1) { setRun(false); return 1 } return Math.min(1, p + 0.008) }), 30); return () => clearInterval(i) }, [run])
  return (
    <Page title={t('Nodi', 'Knots')} back="attrezzi" lead={t('Trascina il cursore e la corda si annoda sotto i tuoi occhi.', 'Drag the slider and watch the rope tie itself.')}>
      <Tabs label={t('Scegli un nodo', 'Choose a knot')} value={id} onChange={v => { setId(v); setPos(1); setRun(false) }} items={KNOTS.map(x => [x.id, l(x.name)])} />
      <div className="split"><div className="stage"><KnotArt k={k} upTo={pos} />
        <div className="player"><button className="btn" onClick={() => { if (!run && pos >= 1) setPos(0); setRun(!run) }}>{run ? t('Pausa', 'Pause') : t('Annoda', 'Tie it')}</button><input type="range" min={0} max={1} step={0.005} value={pos} aria-label={t('Avanzamento del nodo', 'Knot progress')} onChange={e => { setRun(false); setPos(Number(e.target.value)) }} /></div></div>
        <div><h2>{l(k.name)}</h2><p>{l(k.use)}</p><ol className="steps">{k.steps.map((x, i) => <li key={i}>{l(x)}</li>)}</ol></div></div>
      <p className="small">{t('Schemi per imparare a terra. Per arrampicata, corde alte o soccorso serve un istruttore.', 'Diagrams for learning on the ground. Climbing, high ropes or rescue need an instructor.')}</p>
    </Page>
  )
}

/* ---------- Messaggi ---------- */
let audio: AudioContext | undefined
function useSender() {
  const [lit, setLit] = useState(false)
  const [busy, setBusy] = useState<'' | 'sound' | 'light'>('')
  const stopRef = useRef<() => void>(() => {})
  const stop = () => { stopRef.current(); setLit(false); setBusy('') }
  useEffect(() => () => stopRef.current(), [])
  const send = (code: string, mode: 'sound' | 'light') => {
    stop(); if (!code) return
    const u = mode === 'light' ? 220 : 90
    const beeps: [number, number][] = []; let at = 100
    for (const c of code) { if (c === '.' || c === '-') { const len = c === '.' ? u : 3 * u; beeps.push([at, len]); at += len + u } else if (c === ' ') at += 2 * u; else at += 2 * u }
    const timers: ReturnType<typeof setTimeout>[] = []
    let osc: OscillatorNode | undefined
    if (mode === 'sound') {
      audio ??= new AudioContext(); void audio.resume()
      osc = audio.createOscillator(); const g = audio.createGain(); osc.frequency.value = 620; g.gain.value = 0
      osc.connect(g).connect(audio.destination); const t0 = audio.currentTime
      for (const [a, len] of beeps) { g.gain.setTargetAtTime(0.25, t0 + a / 1000, 0.004); g.gain.setTargetAtTime(0, t0 + (a + len) / 1000, 0.004) }
      osc.start()
    } else for (const [a, len] of beeps) timers.push(setTimeout(() => setLit(true), a), setTimeout(() => setLit(false), a + len))
    timers.push(setTimeout(stop, at + 200)); setBusy(mode)
    stopRef.current = () => { timers.forEach(clearTimeout); try { osc?.stop() } catch { /* già ferma */ } stopRef.current = () => {} }
  }
  return { lit, busy, send, stop }
}
const Flagman = ({ c }: { c: string }) => {
  const p = SEMAPHORE[c]
  return <figure className="flagman"><svg viewBox="-60 -62 120 124" aria-hidden="true"><circle cx="0" cy="-24" r="8" className="body" /><path className="body" d="M-7-14H7L5 16H-5Z" /><path className="limb" d="M-3 16-6 44M3 16 6 44" />
    {p?.map((i, k) => { const a = i * 45; return <g key={k} transform={`translate(${k === (p[0] % 7 > 3 ? 1 : 0) ? -5 : 5} -11) rotate(${a})`}><path className="limb" d="M0 0V46" /><path className="flag1" d="M0 28H18V46H0Z" /><path className="flag2" d="M0 46V28L18 46Z" /></g> })}</svg><figcaption>{c}</figcaption></figure>
}
export function Messages() {
  const [tab, setTab] = useState<'morse' | 'semaforo' | 'cesare' | 'tasto'>('morse')
  const [text, setText] = useState(t('Buona strada', 'Good road'))
  const [shift, setShift] = useState(3)
  const [typed, setTyped] = useState('')
  const down = useRef(0), wait = useRef<ReturnType<typeof setTimeout>>(undefined)
  const { lit, busy, send, stop } = useSender()
  const code = toMorse(text), back = /^[.\-/\s]+$/.test(text.trim()) && text.trim() !== ''
  const press = () => { if (!down.current) { down.current = Date.now(); clearTimeout(wait.current) } }
  const release = () => { if (!down.current) return; const len = Date.now() - down.current; down.current = 0; setTyped(x => x + (len < 220 ? '.' : '-')); wait.current = setTimeout(() => { setTyped(x => x + ' '); wait.current = setTimeout(() => setTyped(x => x.trim() + ' / '), 1400) }, 700) }
  useEffect(() => () => clearTimeout(wait.current), [])
  return (
    <Page title={t('Messaggi', 'Messages')} back="attrezzi">
      <Tabs label={t('Tipo di messaggio', 'Message type')} value={tab} onChange={v => { stop(); setTab(v) }} items={[['morse', 'Morse'], ['tasto', t('Tasto morse', 'Morse key')], ['semaforo', t('Semaforo', 'Semaphore')], ['cesare', t('Cifrario', 'Cipher')]]} />
      {tab !== 'tasto' && <Field label={tab === 'morse' ? t('Scrivi un testo, oppure punti e linee', 'Type text, or dots and dashes') : t('Il tuo messaggio', 'Your message')}><textarea rows={2} maxLength={200} value={text} onChange={e => setText(e.target.value)} /></Field>}
      {tab === 'morse' && <><output className="code">{back ? fromMorse(text) : code || '…'}</output><div className="row">{busy ? <button className="btn" onClick={stop}>{t('Ferma', 'Stop')}</button> : <><button className="btn" disabled={!code && !back} onClick={() => send(back ? text : code, 'sound')}>{t('Trasmetti col suono', 'Send by sound')}</button><button className="btn ghost" disabled={!code && !back} onClick={() => send(back ? text : code, 'light')}>{t('Trasmetti con la luce', 'Send by light')}</button></>}</div>
        <p className="small">{t('Con la luce lo schermo lampeggia: evita se qualcuno è sensibile ai lampi.', 'Light makes the screen flash: avoid it near anyone sensitive to flashing.')}</p></>}
      {busy === 'light' && <button className={'beacon ' + (lit ? 'lit' : '')} onClick={stop}><span>{t('Tocca per fermare', 'Tap to stop')}</span></button>}
      {tab === 'tasto' && <div className="key"><output className="code" aria-live="polite">{typed || '· —'}</output><output className="decoded">{typed.trim() && fromMorse(typed.replace(/\/\s*$/, ''))}</output>
        <button className="morse-key" onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); press() }} onPointerUp={release} onPointerCancel={() => { down.current = 0 }} onContextMenu={e => e.preventDefault()} onKeyDown={e => { if (e.key === ' ' && !e.repeat) { e.preventDefault(); press() } }} onKeyUp={e => { if (e.key === ' ') { e.preventDefault(); release() } }}>{t('Tocca breve per il punto, tieni premuto per la linea', 'Tap for a dot, hold for a dash')}</button><button className="link" onClick={() => { clearTimeout(wait.current); setTyped('') }}>{t('Ricomincia', 'Start over')}</button></div>}
      {tab === 'semaforo' && <><div className="flags">{[...plain(text)].map((c, i) => SEMAPHORE[c] ? <Flagman key={i} c={c} /> : c === ' ' ? <span key={i} className="gap" /> : null)}</div><p className="small">{t('Figure viste da chi legge il messaggio.', 'Figures as seen by the person reading.')}</p></>}
      {tab === 'cesare' && <><Field label={t(`Sposta di ${shift} lettere`, `Shift by ${shift} letters`)}><input type="range" min={1} max={25} value={shift} onChange={e => setShift(Number(e.target.value))} /></Field><output className="code">{caesar(text, shift)}</output><p>{t(`Per leggerlo si torna indietro di ${shift}, cioè si sposta di ${26 - shift}.`, `To read it go back ${shift}, that is, shift by ${26 - shift}.`)}</p><button className="btn ghost" onClick={() => { setText(caesar(text, shift)); setShift(26 - shift) }}>{t('Scambia: prova a decifrarlo', 'Swap: try decoding it')}</button></>}
    </Page>
  )
}

/* ---------- Tracce ---------- */
const SIGNS: { id: string; name: L; art: ReactNode }[] = [
  { id: 'dritto', name: ['Vai dritto', 'Go straight on'], art: <path d="M50 88V16M28 38 50 14 72 38" /> },
  { id: 'destra', name: ['Gira a destra', 'Turn right'], art: <path d="M28 88V38H82M62 18 84 38 62 58" /> },
  { id: 'sinistra', name: ['Gira a sinistra', 'Turn left'], art: <path d="M72 88V38H18M38 18 16 38 38 58" /> },
  { id: 'no', name: ['Strada sbagliata', 'Wrong way'], art: <path d="M20 20 80 80M80 20 20 80" /> },
  { id: 'msg', name: ['Messaggio nascosto a 5 passi', 'Message hidden 5 paces away'], art: <><path d="M12 34H52V66H12ZM62 50H92M80 36 94 50 80 64" /><text x="32" y="59">5</text></> },
  { id: 'acqua', name: ['Acqua potabile', 'Drinking water'], art: <path d="M10 36Q23 22 36 36T62 36 90 36M10 62Q23 48 36 62T62 62 90 62" /> },
  { id: 'nonacqua', name: ['Acqua non potabile', 'Unsafe water'], art: <path d="M10 36Q23 22 36 36T62 36 90 36M10 62Q23 48 36 62T62 62 90 62M22 10 78 90" /> },
  { id: 'dividi', name: ['Il gruppo si divide', 'The group splits'], art: <path d="M50 90V56L22 24M50 56 78 24M22 44V24H42M78 44V24H58" /> },
  { id: 'fine', name: ['Fine pista, sono tornato a casa', 'End of trail, gone home'], art: <><circle cx="50" cy="50" r="36" /><circle cx="50" cy="50" r="6" className="dot" /></> },
]
const Sign = ({ x }: { x: (typeof SIGNS)[0] }) => <svg viewBox="0 0 100 100" className="sign" aria-hidden="true">{x.art}</svg>
export function Trail() {
  const mk = (not?: string) => { const pool = SIGNS.filter(x => x.id !== not); const a = pool[Math.floor(Math.random() * pool.length)]; return { a, o: [a, ...SIGNS.filter(x => x !== a).sort(() => Math.random() - 0.5).slice(0, 3)].sort(() => Math.random() - 0.5) } }
  const [q, setQ] = useState<ReturnType<typeof mk> | null>(null)
  const [pick, setPick] = useState('')
  return (
    <Page title={t('Segni di pista', 'Trail signs')} back="attrezzi" lead={t('Si fanno con sassi, rami o terra. A fine gioco si disfano.', 'Make them with stones, sticks or soil. Undo them when the game ends.')}>
      {q ? <div className="quiz"><Sign x={q.a} /><div><h2 aria-live="polite">{!pick ? t('Che cosa significa?', 'What does it mean?') : pick === q.a.id ? t('Giusto, prosegui.', 'Right, carry on.') : t(`No: ${l(q.a.name).toLowerCase()}.`, `No: ${l(q.a.name).toLowerCase()}.`)}</h2><div className="answers">{q.o.map(o => <button key={o.id} disabled={!!pick} className={pick && o.id === q.a.id ? 'right' : pick === o.id ? 'wrong' : ''} onClick={() => setPick(o.id)}>{l(o.name)}</button>)}</div>
        <div className="row">{pick && <button className="btn" onClick={() => { setQ(mk(q.a.id)); setPick('') }}>{t('Un altro segno', 'Another sign')}</button>}<button className="btn ghost" onClick={() => { setQ(null); setPick('') }}>{t('Torna ai segni', 'Back to the signs')}</button></div></div></div>
        : <><button className="btn" onClick={() => setQ(mk())}>{t('Mettiti alla prova', 'Test yourself')}</button><div className="signs">{SIGNS.map(x => <figure key={x.id}><Sign x={x} /><figcaption>{l(x.name)}</figcaption></figure>)}</div></>}
      <p className="small">{t('I segni cambiano un po’ da gruppo a gruppo: accordatevi prima di partire.', 'Signs vary a little between groups: agree on them before you set off.')}</p>
    </Page>
  )
}

/* ---------- Bussola ---------- */
type OriEvent = DeviceOrientationEvent & { webkitCompassHeading?: number }
export function Compass() {
  const [head, setHead] = useState<number | null>(null)
  const [state, setState] = useState<'off' | 'wait' | 'on' | 'none'>('off')
  const [az, setAz] = useState(60)
  const [pace, setPace] = useState(65)
  const [count, setCount] = useState(0)
  useEffect(() => {
    if (state !== 'wait' && state !== 'on') return
    const h = (e: Event) => { const o = e as OriEvent; const v = o.webkitCompassHeading ?? ((o.absolute || e.type === 'deviceorientationabsolute') && o.alpha !== null ? 360 - o.alpha : null); if (v !== null) { setHead(Math.round(v) % 360); setState('on') } }
    addEventListener('deviceorientationabsolute', h); addEventListener('deviceorientation', h)
    const i = setTimeout(() => setState(x => x === 'wait' ? 'none' : x), 2500)
    return () => { removeEventListener('deviceorientationabsolute', h); removeEventListener('deviceorientation', h); clearTimeout(i) }
  }, [state === 'off' || state === 'none'])
  const begin = async () => { const D = window.DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> } | undefined; try { if (D?.requestPermission && await D.requestPermission() !== 'granted') return setState('none') } catch { return setState('none') } setState('wait') }
  const turn = head ?? 0, dirs = [t('N', 'N'), 'NE', 'E', 'SE', 'S', t('SO', 'SW'), t('O', 'W'), t('NO', 'NW')]
  return (
    <Page title={t('Bussola', 'Compass')} back="attrezzi">
      <div className="split"><div className="dial-box"><svg viewBox="-110 -110 220 220" className="dial" role="img" aria-label={head === null ? t('Quadrante della bussola', 'Compass dial') : `${head}°`}><circle r="104" className="rim" /><g transform={`rotate(${-turn})`}>{Array.from({ length: 72 }, (_, i) => <path key={i} className="tick" d={`M0-98V${i % 6 ? -92 : -84}`} transform={`rotate(${i * 5})`} />)}{dirs.map((x, i) => <text key={x} y={i % 2 ? -66 : -62} className={i % 2 ? 'minor' : 'major'} transform={`rotate(${i * 45})`}>{x}</text>)}<path className="needle" d="M0-54 10 0H-10Z" /><path className="tail" d="M0 54 10 0H-10Z" /><path className="course" d="M-7-104 0-88 7-104Z" transform={`rotate(${az})`} /></g><path className="lubber" d="M0-108V-90" /></svg>
        <p className="big-num" aria-live="off">{head === null ? '—' : `${head}°`}</p>
        {state === 'off' && <button className="btn" onClick={begin}>{t('Accendi la bussola', 'Turn on the compass')}</button>}
        {state === 'none' && <p>{t('Questo dispositivo non ha una bussola utilizzabile. Puoi comunque calcolare la rotta qui accanto.', 'This device has no usable compass. You can still work out your bearing here.')}</p>}
        {state === 'on' && <p className="small">{t('Tienilo in piano, lontano da metallo e magneti. Controlla sempre con una bussola vera.', 'Hold it flat, away from metal and magnets. Always check against a real compass.')}</p>}</div>
        <div><section className="block"><h2>{t('Rotta e ritorno', 'Bearing and return')}</h2><Num label={t('Azimut di andata, gradi', 'Outward bearing, degrees')} max={360} value={az} onChange={setAz} /><p>{t('Per tornare indietro segui ', 'To come back follow ')}<b className="big-num">{backAzimuth(az)}°</b></p></section>
          <section className="block"><h2>{t('Conta i passi doppi', 'Count double paces')}</h2><Num label={t('Passi doppi in 100 metri', 'Double paces in 100 metres')} min={20} max={150} value={pace} onChange={setPace} /><div className="row"><button className="btn big" onClick={() => setCount(count + 10)}>+10</button><p className="big-num">{Math.round(count / pace * 100)} m</p><button className="link" onClick={() => setCount(0)}>{t('Azzera', 'Reset')}</button></div></section></div></div>
      <section className="block"><h2>{t('Se la bussola non c’è', 'Without a compass')}</h2><p>{t('Di notte cerca il Grande Carro: prolunga cinque volte la distanza tra le due stelle in fondo al carro e trovi la Polare, che indica il nord. Di giorno il sole è a sud verso mezzogiorno solare, cioè circa le 12:30 in inverno e le 13:30 in estate in Italia.', 'At night find the Plough: extend the line of its two end stars five times and you reach Polaris, which marks north. By day the sun stands due south at solar noon, roughly 12:30 in winter and 13:30 in summer in Italy.')}</p></section>
    </Page>
  )
}

/* ---------- Luce ---------- */
const CITIES: [string, number, number][] = [['Torino', 45.07, 7.69], ['Roma', 41.9, 12.5], ['Palermo', 38.12, 13.36], ['Paris', 48.86, 2.35], ['Berlin', 52.52, 13.4], ['Wien', 48.21, 16.37], ['London', 51.51, -0.13], ['Madrid', 40.42, -3.7], ['Lisboa', 38.72, -9.14], ['Warszawa', 52.23, 21.01], ['Athína', 37.98, 23.73], ['Stockholm', 59.33, 18.07]]
export function Light() {
  const { place } = useStore()
  const [now, setNow] = useState(new Date())
  useEffect(() => { const i = setInterval(() => setNow(new Date()), 30000); return () => clearInterval(i) }, [])
  const sun = place && sunTimes(now, place.lat, place.lon)
  const f = (x: Date) => x.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })
  const k = sun ? (now.getTime() - sun.rise.getTime()) / (sun.set.getTime() - sun.rise.getTime()) : 0
  const day = k > 0 && k < 1, a = Math.PI * (1 - Math.max(0, Math.min(1, k)))
  return (
    <Page title={t('Luce rimasta', 'Light left')} back="attrezzi" lead={t('Quanto manca al buio, per sapere quando montare le tende.', 'How long until dark, so you know when to pitch.')}>
      <div className="row end"><button className="btn" onClick={async () => { try { const p = await locate(); set({ place: { name: t('Dove sei ora', 'Where you are'), lat: +p.lat.toFixed(2), lon: +p.lon.toFixed(2) } }) } catch { say(t('Posizione non disponibile. Scegli una città vicina.', 'Location unavailable. Pick a nearby city.')) } }}>{t('Usa la mia posizione', 'Use my location')}</button>
        <Field label={t('Oppure una città vicina', 'Or a nearby city')}><select value={CITIES.some(c => c[0] === place?.name) ? place!.name : ''} onChange={e => { const c = CITIES.find(x => x[0] === e.target.value); if (c) set({ place: { name: c[0], lat: c[1], lon: c[2] } }) }}><option value="">{t('Scegli…', 'Choose…')}</option>{CITIES.map(c => <option key={c[0]}>{c[0]}</option>)}</select></Field></div>
      {!place ? <Empty>{t('Il calcolo avviene sul telefono: la posizione, arrotondata a circa un chilometro, non esce da qui.', 'It is worked out on your phone: the location, rounded to about a kilometre, never leaves it.')}</Empty> : !sun ? <p className="lead">{t('Qui oggi il sole non sorge o non tramonta.', 'Here today the sun does not rise or does not set.')}</p> :
        <div className="arc"><svg viewBox="0 0 400 220" aria-hidden="true"><path className="arc-line" d="M30 190A170 170 0 0 1 370 190" /><path className="arc-ground" d="M0 190H400" />{day && <circle className="arc-sun" cx={200 + 170 * Math.cos(a)} cy={190 - 170 * Math.sin(a)} r="16" />}<text x="30" y="212">{f(sun.rise)}</text><text x="370" y="212">{f(sun.set)}</text></svg>
          <p className="big-num">{day ? hm((sun.set.getTime() - now.getTime()) / 60000) : t('È buio', 'It is dark')}</p><p>{place.name}{day ? '' : t(`, alba alle ${f(sun.rise)}`, `, sunrise at ${f(sun.rise)}`)}</p></div>}
      <p className="small">{t('Orari per un orizzonte piatto. In valle o nel bosco il buio arriva prima.', 'Times assume a flat horizon. In valleys or woods it gets dark sooner.')}</p>
    </Page>
  )
}

/* ---------- Zaino ---------- */
export function Pack() {
  const s = useStore()
  const [id, setId] = useState(PACKS[0].id)
  const [text, setText] = useState('')
  const [g, setG] = useState(300)
  const [kg, setKg] = useState(55)
  const base = PACKS.find(p => p.id === id)!
  const items = s.pack[id] ?? base.items.map(([n, w], i) => ({ id: 'b' + i, text: '', g: w, done: false }))
  const label = (x: { id: string; text: string }) => x.text || (base.items[Number(x.id.slice(1))] ? l(base.items[Number(x.id.slice(1))][0]) : '')
  const save = (x: typeof items) => set(y => ({ pack: { ...y.pack, [id]: x } }))
  const tot = items.reduce((a, x) => a + x.g, 0) / 1000, inside = items.filter(x => x.done).length, max = kg / 5
  const n1 = (x: number) => x.toLocaleString(locale(), { maximumFractionDigits: 1 })
  return (
    <Page title={t('Zaino', 'Rucksack')} back="attrezzi">
      <Tabs label={t('Per dove', 'For what')} value={id} onChange={setId} items={PACKS.map(p => [p.id, l(p.name)])} />
      <div className="split"><div><ul className="checklist">{items.map(x => <li key={x.id}><label><input type="checkbox" checked={x.done} onChange={() => save(items.map(y => y.id === x.id ? { ...y, done: !y.done } : y))} /><span>{label(x)}</span></label><small>{x.g} g</small><IconBtn n="x" label={t(`Togli ${label(x)}`, `Remove ${label(x)}`)} onClick={() => { const before = get().pack; save(items.filter(y => y.id !== x.id)); say(t('Tolto dallo zaino', 'Removed'), { pack: before }) }} /></li>)}</ul>
        <form className="inline" onSubmit={e => { e.preventDefault(); if (text.trim()) save([...items, { id: 'x' + uid(), text: text.trim(), g, done: false }]); setText('') }}><Field label={t('Aggiungi', 'Add')}><input value={text} maxLength={60} onChange={e => setText(e.target.value)} /></Field><Num label={t('Grammi', 'Grams')} max={20000} value={g} onChange={setG} /><button className="btn">{t('Metti', 'Pack')}</button></form></div>
        <aside className="weigh"><p className="big-num">{n1(tot)} kg</p><p>{t(`${inside} cose su ${items.length} già dentro`, `${inside} of ${items.length} things packed`)}</p>
          <Num label={t('Quanto pesi, kg (non viene salvato)', 'Your weight, kg (not saved)')} min={15} max={200} value={kg} onChange={setKg} /><div className="meter"><i style={{ width: `${Math.min(100, tot / max * 100)}%` }} className={tot > max ? 'over' : ''} /></div>
          <p>{tot > max ? t(`Troppo: per te conviene stare sotto ${n1(max)} kg.`, `Too heavy: stay under ${n1(max)} kg.`) : t(`Va bene: il limite prudente per te è ${n1(max)} kg.`, `Fine: a cautious limit for you is ${n1(max)} kg.`)}</p>
          <button className="link" onClick={() => { const before = get().pack; const pack = { ...before }; delete pack[id]; set({ pack }); say(t('Lista ricominciata', 'List reset'), { pack: before }) }}>{t('Ricomincia la lista', 'Reset the list')}</button></aside></div>
    </Page>
  )
}

/* ---------- Giochi ---------- */
export function Games() {
  const s = useStore()
  const w = anySection(s.profile!.section)?.world
  const [place, setPlace] = useState<'any' | 'in' | 'out'>('any')
  const sub = useRoute().split('/')[1], want = GAMES.find(g => g.id === sub)
  const [age, setAge] = useState(Math.max(want?.age ?? 0, w === 'branco' ? 8 : w === 'reparto' ? 12 : 16))
  const [min, setMin] = useState(60)
  const [open, setOpen] = useState(want?.id ?? '')
  useEffect(() => { if (want) setTimeout(() => document.getElementById('g-' + want.id)?.scrollIntoView({ block: 'start' }), 60) }, [])
  const list = GAMES.filter(g => (place === 'any' || g.place === 'any' || g.place === place) && g.age <= age && g.min <= min)
  const pick = () => { const g = list[Math.floor(Math.random() * list.length)]; setOpen(g.id); setTimeout(() => document.getElementById('g-' + g.id)?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }), 30) }
  return (
    <Page title={t('Giochi', 'Games')} back="attrezzi">
      <Tabs label={t('Dove', 'Where')} value={place} onChange={setPlace} items={[['any', t('Ovunque', 'Anywhere')], ['out', t('All’aperto', 'Outdoors')], ['in', t('Al chiuso', 'Indoors')]]} />
      <div className="cols"><Field label={t(`I più piccoli hanno ${age} anni`, `The youngest are ${age}`)}><input type="range" min={6} max={18} value={age} onChange={e => setAge(+e.target.value)} /></Field><Field label={t(`Abbiamo ${min} minuti`, `We have ${min} minutes`)}><input type="range" min={10} max={60} step={5} value={min} onChange={e => setMin(+e.target.value)} /></Field></div>
      <div className="row"><button className="btn" disabled={!list.length} onClick={pick}>{t('Pesca un gioco a caso', 'Pick one at random')}</button><span>{list.length === 1 ? t('1 gioco adatto', '1 game fits') : t(`${list.length} giochi adatti`, `${list.length} games fit`)}</span></div>
      <div className="lines">{list.map(g => <details key={g.id} id={'g-' + g.id} open={open === g.id} onToggle={e => { const o = e.currentTarget.open; setOpen(x => o ? g.id : x === g.id ? '' : x) }}><summary><b>{l(g.name)}</b><span>{g.min} min · {t(`da ${g.players} persone`, `${g.players}+ people`)} · {[t('calmo', 'calm'), t('attivo', 'active'), t('di corsa', 'running')][g.energy - 1]}</span></summary><p>{l(g.how)}</p><p><b>{t('Serve: ', 'You need: ')}</b>{l(g.kit)}</p></details>)}</div>
    </Page>
  )
}

/* ---------- Cambusa ---------- */
export function Kitchen() {
  const [n, setN] = useState({ a: 0, b: 24, c: 5 })
  const [meals, setMeals] = useState(1)
  const [on, setOn] = useState<string[]>(['pasta', 'passata', 'formaggio', 'pane', 'frutta', 'olio'])
  const eq = n.a * 0.75 + n.b + n.c * 1.15
  const fmt = (g: number, u: string) => g >= 1000 ? `${(Math.ceil(g / 100) / 10).toLocaleString(locale())} ${u === 'g' ? 'kg' : 'l'}` : `${Math.ceil(g / 10) * 10} ${u}`
  return (
    <Page title={t('Cambusa', 'Camp kitchen')} back="attrezzi" lead={t('Quanto comprare, senza buttare niente.', 'How much to buy, without waste.')}>
      <div className="cols"><Num label={t('Fino a 11 anni', 'Up to 11')} max={500} value={n.a} onChange={a => setN({ ...n, a })} /><Num label={t('Da 12 a 15 anni', '12 to 15')} max={500} value={n.b} onChange={b => setN({ ...n, b })} /><Num label={t('Dai 16 in su', '16 and over')} max={500} value={n.c} onChange={c => setN({ ...n, c })} /><Num label={t('Pasti uguali', 'Identical meals')} min={1} max={50} value={meals} onChange={setMeals} /></div>
      <div className="present" role="group" aria-label={t('Ingredienti', 'Ingredients')}>{FOOD.map(x => <button key={x.id} aria-pressed={on.includes(x.id)} onClick={() => setOn(on.includes(x.id) ? on.filter(y => y !== x.id) : [...on, x.id])}>{on.includes(x.id) && <Icon n="check" s={18} />}{l(x.name)}</button>)}</div>
      <table className="shop"><thead><tr><th>{t('Ingrediente', 'Ingredient')}</th><th>{t('A testa', 'Each')}</th><th>{t('Da comprare', 'To buy')}</th></tr></thead><tbody>{FOOD.filter(x => on.includes(x.id)).map(x => <tr key={x.id}><td>{l(x.name)}</td><td>{x.g} {x.unit}</td><td><b>{fmt(x.g * eq * meals, x.unit)}</b></td></tr>)}</tbody></table>
      <p className="small">{t('Dosi di partenza per chi si muove molto: correggile con la vostra esperienza. Raccogli allergie e diete dalle famiglie, prima di fare la spesa.', 'Starting amounts for active people: adjust with experience. Ask families about allergies and diets before you shop.')}</p>
    </Page>
  )
}

/* ---------- Primo soccorso ---------- */
export function Aid() {
  const [pos, setPos] = useState(''); useOpen()
  return (
    <Page title={t('Primo soccorso', 'First aid')} back="attrezzi">
      <div className="sos"><a href="tel:112">{t('Chiama il 112', 'Call 112')}</a><div><p><b>{t('Di’ dove sei, che cosa è successo, quante persone. Non chiudere per primo.', 'Say where you are, what happened, how many people. Don’t hang up first.')}</b> {t('Il 112 vale in tutta l’Unione Europea e nel Regno Unito.', '112 works across the European Union and in the UK.')}</p>
        {pos ? <output className="code">{pos}</output> : <button className="btn ghost" onClick={async () => { try { const p = await locate(); setPos(`${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}`) } catch { say(t('Posizione non disponibile. Descrivi sentiero, cartelli e punti visibili.', 'Location unavailable. Describe the trail, signs and landmarks.')) } }}>{t('Mostra le mie coordinate', 'Show my coordinates')}</button>}</div></div>
      <div className="lines">{AID.map(a => <details key={a.id} id={'v-' + a.id}><summary><b>{l(a.title)}</b></summary><ol className="steps">{a.steps.map((x, i) => <li key={i}>{l(x)}</li>)}</ol><p className="alarm">{l(a.alarm)}</p></details>)}</div>
      <p className="small">{t('Promemoria per chi ha già fatto un corso: non sostituisce formazione o medico. Se sei minorenne, chiama subito un adulto.', 'A reminder for people who have taken a course: it replaces neither training nor a doctor. If you are under 18, get an adult at once.')}</p>
    </Page>
  )
}

