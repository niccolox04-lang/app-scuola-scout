import { Chess } from 'chess.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { endOf, fromUci, replay } from '../../../supabase/functions/_shared/rules.ts';
import { chiedi } from '../../gioco/allenatore.ts';
import { type Bot, candidate, inSan, type Stile, trovaBot } from '../../gioco/bot.ts';
import { descrivi, GENERICA, giudica, type Giudizio, VOTI } from '../../gioco/giudizio.ts';
import { useApp } from '../../lib/contesto.tsx';
import { it, maiuscola, MOTIVI } from '../../lib/formato.ts';
import { analyse, type Line, mostraValutazione, preload, winPct } from '../../lib/motore.ts';
import { go, query } from '../../lib/rotta.ts';
import { rpc } from '../../lib/supabase.ts';
import { suona, suonaMossa } from '../../lib/suoni.ts';
import type { Color } from '../../lib/tipi.ts';
import Scacchiera, { type Arrow } from '../../scacchiera/Scacchiera.tsx';
import { Camillo, Dice } from '../../ui/Camillo.tsx';
import { Avatar, Coriandoli, Dialogo, Tasto } from '../../ui/Comuni.tsx';
import { Icona } from '../../ui/Icona.tsx';
import { Banco } from '../allena/Esercizio.tsx';
import { Emblema } from './Personaggi.tsx';
import { Mosse } from './Mosse.tsx';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'; const KEY = 'cav-scacchi-partita';
interface Setup { contro: string; color: Color; fen: string; elo: number; stile: Stile; cieca: boolean; ia: boolean }
interface Salvata { setup: Setup; moves: string[]; url: string }
export const salvata = (): Salvata | null => { try { const s = JSON.parse(localStorage.getItem(KEY) ?? 'null'); return s?.moves?.length ? s : null; } catch { return null; } };
function leggi(elo: number): Setup {
  const q = query(); const s = salvata(); if (q.get('riprendi') && s) return s.setup;
  const contro = q.get('contro') ?? 'maestro'; const c = q.get('colore'); let fen = q.get('fen') ?? START; try { new Chess(fen); } catch { fen = START; }
  const b = trovaBot(contro.replace('bot-', '')); const stile = q.get('stile') as Stile;
  return { contro, fen, color: c === 'w' || c === 'b' ? c : Math.random() < 0.5 ? 'w' : 'b', elo: b?.elo ?? Math.max(400, Math.min(2600, Number(q.get('elo')) || elo)), stile: b?.stile ?? (['attacco', 'solido'].includes(stile) ? stile : 'equilibrato'), cieca: q.get('cieca') === '1', ia: contro === 'maestro' };
}
const Voce = ({ bot, pensa, children }: { bot?: Bot; pensa: boolean; children: React.ReactNode }) => (bot ? <div className="dice"><Emblema b={bot} /><div className="fumetto"><p role="status">{children}</p></div></div> : <Dice umore={pensa ? 'pensa' : 'sereno'}><p role="status">{children}</p></Dice>);
interface Detto { chi: 'io' | 'c'; t: string }

export default function Solo() {
  const { me, fail, refresh } = useApp(); const setup = useMemo(() => leggi(Math.round((me.ratings.tattiche.rating + me.ratings.rapida.rating) / 2) - 150), []); const bot = trovaBot(setup.contro.replace('bot-', '')); const amico = setup.contro === 'amico';
  const [moves, setMoves] = useState<string[]>(() => (query().get('riprendi') ? salvata()?.moves ?? [] : [])); const g = useMemo(() => replay(setup.fen, moves), [moves]); const fen = g.fen(); const sans = useMemo(() => g.history(), [g]);
  const end = useMemo(() => endOf(g, 'classica', { w: 0, b: 0 }), [g]); const [resa, setResa] = useState(false); const over = Boolean(end) || resa; const mio = amico || g.turn() === setup.color;
  const [side, setSide] = useState<Color>(setup.color); const [think, setThink] = useState(false); const [say, setSay] = useState<string>(bot?.ciao ?? (amico ? 'Passatevi il telefono a ogni mossa.' : 'Giochiamo. Ti spiego le mie idee mossa per mossa.')); const [giud, setGiud] = useState<(Giudizio & { san: string }) | null>(null); const [arrows, setArrows] = useState<Arrow[]>([]);
  const [warn, setWarn] = useState<{ uci: string; san: string; g: Giudizio } | null>(null); const [opt, setOpt] = useState(() => { try { return { commenti: true, guardia: true, barra: false, ...JSON.parse(localStorage.getItem('cav-scacchi-solo') ?? '{}') }; } catch { return { commenti: true, guardia: true, barra: false }; } });
  const [cp, setCp] = useState<number | null>(null); const [view, setView] = useState<number | null>(null); const [ask, setAsk] = useState(false); const [menu, setMenu] = useState(false); const [res, setRes] = useState<{ id: string; xp: number } | null>(null); const [hint, setHint] = useState(0); const [chat, setChat] = useState<Detto[]>([]); const [q, setQ] = useState(''); const [chatting, setChatting] = useState(false); const [openChat, setOpenChat] = useState(false);
  const alive = useRef(true); const job = useRef(0); const before = useRef<{ fen: string; p: Promise<Line[]> } | null>(null); const saved = useRef(false); const iaOff = useRef(false); const cur = useRef(moves); cur.current = moves;
  useEffect(() => { alive.current = true; if (!amico) preload(); return () => { alive.current = false; job.current++; }; }, []);
  const set = (o: Partial<typeof opt>) => { const n = { ...opt, ...o }; setOpt(n); try { localStorage.setItem('cav-scacchi-solo', JSON.stringify(n)); } catch { /* spazio non disponibile */ } };
  const lines = (f: string) => { if (before.current?.fen !== f) before.current = { fen: f, p: analyse(f, { lines: 3, ms: 700, depth: 13 }) }; return before.current.p; };
  useEffect(() => { try { if (moves.length && !over) localStorage.setItem(KEY, JSON.stringify({ setup, moves, url: '/gioca/solo?riprendi=1' })); if (over) localStorage.removeItem(KEY); } catch { /* spazio non disponibile */ } }, [moves, over]);

  // analisi anticipata mentre si pensa: così il giudizio arriva subito
  useEffect(() => { if (amico || over || !mio) return; let on = true; void lines(fen).then((l) => { if (on && l[0]) setCp(setup.color === 'w' ? l[0].cp : -l[0].cp); }); return () => { on = false; }; }, [fen, mio, over]);

  const rispondi = useCallback(async (ms: string[], ultimo?: { san: string; g: Giudizio | null; alt: string[] }) => {
    const my = ++job.current; setThink(true); const c = replay(setup.fen, ms); const f = c.fen(); const t0 = Date.now();
    const { scelta, altre } = await candidate(f, setup.elo, setup.stile); if (!alive.current || my !== job.current) return;
    let uci = scelta.uci; let idea = '';
    if (setup.ia && !iaOff.current) {
      try {
        const top = [scelta, ...altre.filter((a) => a.uci !== scelta.uci && a.cp > scelta.cp - 90)].slice(0, 5);
        const r = await chiedi<{ move: string; idea: string; comment: string }>('play', { fen: f, moves: c.history(), level: `forza ${setup.elo}`, style: setup.stile, best: top.map((x) => `${x.san} (${(x.cp / 100).toFixed(1)}; ${inSan(f, x.pv, 4).join(' ')})`), move: ultimo?.san, verdict: ultimo?.g ? VOTI[ultimo.g.voto] : '', alternatives: ultimo?.alt ?? [] });
        if (!alive.current || my !== job.current) return;
        if (r.available) { const m = new Chess(f).move(r.move); const u = m.from + m.to + (m.promotion ?? ''); if (top.some((x) => x.uci === u)) { uci = u; idea = r.idea; if (r.comment) setGiud((x) => (x ? { ...x, testo: r.comment } : x)); } }
        else iaOff.current = true;
      } catch { iaOff.current = true; }
    }
    const wait = Math.max(0, 550 - (Date.now() - t0)); await new Promise((r) => setTimeout(r, wait)); if (!alive.current || my !== job.current) return;
    const m = c.move(fromUci(uci)); suonaMossa(m.san); setMoves([...ms, uci]); setThink(false); setHint(0); setArrows([]);
    const che = descrivi(f, uci); if (!bot) setSay(idea || (che === GENERICA ? `Ho giocato ${it(m.san)}. Tocca a te.` : `${it(m.san)}: ${che}.`)); else if (ms.length < 3) setSay(bot.d);
  }, [setup]);
  // il computer apre, oppure riprende una partita lasciata sul suo turno
  useEffect(() => { if (!amico && !over && !mio && !think) void rispondi(moves); }, []);

  async function commit(uci: string, gi: Giudizio | null) {
    setWarn(null); setArrows([]); setHint(0); const c = replay(setup.fen, cur.current); const f = c.fen(); const m = c.move(fromUci(uci)); suonaMossa(m.san); const ms = [...cur.current, uci]; setMoves(ms);
    if (amico) { if (!endOf(c, 'classica', { w: 0, b: 0 })) setTimeout(() => setSide(c.turn()), 350); return; }
    if (endOf(c, 'classica', { w: 0, b: 0 })) return;
    let x = gi; const my = job.current; setThink(true);
    if (!x && opt.commenti) { x = await giudica(f, uci, { before: await lines(f), ms: 450, depth: 12 }); if (!alive.current || my !== job.current) return; }
    setGiud(x && opt.commenti ? { ...x, san: m.san } : null); if (x) setCp(setup.color === 'w' ? x.cp : -x.cp);
    void rispondi(ms, { san: m.san, g: x, alt: (await lines(f)).map((l) => inSan(f, l.uci, 4).join(' ')) });
  }
  async function onMove(m: { uci: string; san: string }) {
    if (amico || !opt.guardia) return commit(m.uci, null);
    const f = fen; setThink(true); const my = ++job.current; const x = await giudica(f, m.uci, { before: await lines(f), ms: 450, depth: 12 }); if (!alive.current || my !== job.current) return; setThink(false);
    if (x.voto === 'grave' && x.best) { suona('sbagliato'); setWarn({ ...m, g: x }); return; }
    return commit(m.uci, x);
  }
  function undo() { job.current++; setThink(false); setGiud(null); setArrows([]); setView(null); setWarn(null); setSay('Riprova da qui.'); const n = amico ? 1 : mio && !think ? 2 : 1; const ms = moves.slice(0, Math.max(0, moves.length - n)); setMoves(ms); const c = replay(setup.fen, ms); if (amico) setSide(c.turn()); else if (c.turn() !== setup.color) void rispondi(ms); }
  async function aiuto() { const l = (await lines(fen))[0]; if (!l) return setSay('Il motore non è disponibile. Controlla scacchi, catture e minacce.'); const u = l.uci[0]; if (hint === 0) { setHint(1); setSay(`C'è una mossa che ${descrivi(fen, u, l)}. La vedi?`); } else { setArrows([{ from: u.slice(0, 2), to: u.slice(2, 4), tone: 'ok' }]); setSay(`La mia idea è ${it(new Chess(fen).move(fromUci(u)).san)}.`); } }
  async function rischio() {   // passa il turno all'avversario e guarda che cosa farebbe
    const p = fen.split(' '); p[1] = p[1] === 'w' ? 'b' : 'w'; p[3] = '-'; const f = p.join(' '); try { if (g.isCheck()) return setSay('Sei sotto scacco: prima devi pararlo.'); const l = (await analyse(f, { ms: 600, depth: 12 }))[0]; if (!l) return; const u = l.uci[0]; const ora = (await lines(fen))[0]?.cp ?? 0; const serio = l.cp + ora > 130; setArrows([{ from: u.slice(0, 2), to: u.slice(2, 4), tone: serio ? 'no' : 'idea' }]); const san = it(new Chess(f).move(fromUci(u)).san); setSay(serio ? `Attento a ${san}: ${descrivi(f, u, l)}.` : `Nessuna minaccia seria. Se toccasse a me giocherei ${san}.`); } catch { setSay('Nessuna minaccia immediata.'); }
  }
  async function domanda(t = q) {
    if (!t.trim() || chatting) return; const h = chat.slice(-6).map((c) => c.t); setChat([...chat, { chi: 'io', t }]); setQ(''); setChatting(true); const l = await lines(fen); const best = l.map((x) => `${inSan(fen, x.uci, 4).join(' ')} (${(x.cp / 100).toFixed(1)})`); let a = '';
    try { const r = await chiedi<{ text: string }>('chat', { fen, color: setup.color, moves: sans, best, question: t, history: h }); a = r.available ? r.text : ''; } catch (e) { a = (e as Error).message; }
    if (!a) a = l[0] ? `L'allenatore IA adesso non risponde. Dal motore: la mossa più forte è ${it(inSan(fen, l[0].uci, 1)[0])}, che ${descrivi(fen, l[0].uci[0], l[0])}.` : 'L\'allenatore IA adesso non risponde. Riprova più tardi.';
    if (alive.current) { setChat((c) => [...c, { chi: 'c', t: a }]); setChatting(false); }
  }
  const result = end?.result ?? (resa ? (setup.color === 'w' ? '0-1' : '1-0') : null); const won = result && result !== '1/2-1/2' && (result === '1-0') === (setup.color === 'w');
  useEffect(() => {
    if (!over || saved.current || amico || !result) return; saved.current = true; job.current++; setThink(false); suona(won ? 'vittoria' : result === '1/2-1/2' ? 'inizio' : 'sconfitta'); if (bot) setSay(won ? bot.perde : result === '1/2-1/2' ? 'Patta. Ne riparliamo.' : bot.vince);
    if (moves.length) rpc<{ id: string; xp: number }>('save_solo_game', { p_opponent: setup.contro, p_color: setup.color, p_fen_start: setup.fen, p_moves: moves, p_result: result }).then((r) => { setRes(r); void refresh(); }).catch(fail);
  }, [over]);
  const shown = view === null ? fen : replay(setup.fen, moves.slice(0, view)).fen(); const nome = bot?.n ?? (amico ? 'Due giocatori' : setup.contro === 'maestro' ? 'Camillo' : 'Avversario su misura');
  const pct = cp === null ? 50 : winPct(cp);
  return <div className="attivita">
    <header className="guida"><button type="button" className="tondo" aria-label="Esci" onClick={() => go('/gioca')}><Icona n="chiudi" /></button><span className="gioc">{bot ? <Emblema b={bot} /> : amico ? <Avatar /> : <span className="avatar av-cam"><Camillo /></span>}<span><b>{nome}</b><small>{amico ? 'stesso schermo' : `forza ${setup.elo}`}</small></span></span><span className="spazio" /><button type="button" className="tondo" aria-label="Gira la scacchiera" onClick={() => setSide(side === 'w' ? 'b' : 'w')}><Icona n="gira" /></button><button type="button" className="tondo" aria-label="Opzioni" onClick={() => setMenu(true)}><Icona n="ruota" /></button></header>
    <main className="att-c">{over && won && <Coriandoli />}
      <Banco board={<><Scacchiera fen={shown} side={side} can={!over && view === null && !think && !warn && mio ? (amico ? 'both' : setup.color) : null} last={(view === null ? moves : moves.slice(0, view)).at(-1)} arrows={warn ? [{ from: warn.g.best!.uci[0].slice(0, 2), to: warn.g.best!.uci[0].slice(2, 4), tone: 'ok' }] : arrows} blind={setup.cieca && !over && view === null} onMove={onMove} />{opt.barra && !amico && <div className="vantaggio" role="img" aria-label={`Valutazione ${cp === null ? 'in arrivo' : mostraValutazione(cp)}`}><i style={{ transform: `scaleX(${pct / 100})` }} /><span>{cp === null ? '…' : mostraValutazione(cp)}</span></div>}</>}>
        {over ? <div className="colonna"><Dice umore={won ? 'festa' : result === '1/2-1/2' ? 'sereno' : 'triste'} vivo><h2>{amico ? (result === '1/2-1/2' ? 'Patta' : `Vince il ${result === '1-0' ? 'bianco' : 'nero'}`) : won ? 'Hai vinto!' : result === '1/2-1/2' ? 'Patta' : 'Hai perso'}</h2><p>{maiuscola(end ? MOTIVI[end.reason] : 'per abbandono')}. {bot && say}</p></Dice>{res && res.xp > 0 && <p className="nota ok">+{res.xp} punti</p>}{res && <Tasto icona="grafico" onClick={() => go(`/analisi/solo/${res.id}`)}>Analizza la partita</Tasto>}<Tasto tono="chiaro" icona="ripeti" onClick={() => go(`/gioca/solo?contro=${setup.contro}&colore=${setup.color === 'w' ? 'b' : 'w'}&elo=${setup.elo}&stile=${setup.stile}${setup.fen === START ? '' : `&fen=${encodeURIComponent(setup.fen)}`}&n=${Date.now()}`)}>Rivincita</Tasto><Tasto tono="testo" onClick={() => go('/gioca')}>Torna a Gioca</Tasto></div>
          : warn ? <div className="colonna"><Dice umore="sorpresa" vivo><h2>Aspetta un attimo</h2><p>{warn.g.testo}</p></Dice><Tasto tono="menta" onClick={() => commit(warn.g.best!.uci[0], { ...warn.g, voto: 'migliore', loss: 0, testo: `Bene: ${descrivi(fen, warn.g.best!.uci[0], warn.g.best)}.` })}>Gioca {it(new Chess(fen).move(fromUci(warn.g.best!.uci[0])).san)}</Tasto><div className="fila"><Tasto tono="chiaro" onClick={() => setWarn(null)}>Ci ripenso</Tasto><Tasto tono="testo" onClick={() => commit(warn.uci, warn.g)}>Tengo {it(warn.san)}</Tasto></div></div>
          : <>{giud && <div className={`giudizio v-${giud.voto}`} role="status"><b>{it(giud.san)}<span>{VOTI[giud.voto]}</span></b><p>{giud.testo}</p></div>}
            <Voce bot={bot} pensa={think}>{think ? (mio ? 'Controllo la mossa…' : `${bot?.n ?? 'Camillo'} sta pensando…`) : say}</Voce>
            {setup.cieca && <p className="nota">Ultima mossa: <b>{sans.length ? it(sans.at(-1)!) : 'nessuna'}</b></p>}
            {!amico && <div className="strumenti"><button type="button" onClick={aiuto} disabled={!mio || think}><Icona n="idea" />{hint ? 'Mostra' : 'Idea'}</button><button type="button" onClick={rischio} disabled={!mio || think}><Icona n="occhio" />Rischi</button><button type="button" onClick={() => setOpenChat(!openChat)} aria-expanded={openChat}><Icona n="messaggio" />Chiedi</button><button type="button" onClick={undo} disabled={moves.length < (setup.color === 'w' ? 1 : 2)}><Icona n="indietro" />Annulla</button></div>}
            {amico && <div className="strumenti"><button type="button" onClick={undo} disabled={!moves.length}><Icona n="indietro" />Annulla</button></div>}
            {openChat && <section className="chat" aria-label="Chiedi a Camillo"><div role="log">{chat.length ? chat.map((c, i) => <p key={i} className={c.chi}>{c.t}</p>) : <div className="fila">{['Che piano ho?', 'Cosa minaccia?', 'Chi sta meglio e perché?'].map((x) => <button type="button" key={x} className="esempio" onClick={() => domanda(x)}>{x}</button>)}</div>}{chatting && <p className="c">…</p>}</div><form className="riga-invio" onSubmit={(e) => { e.preventDefault(); void domanda(); }}><input aria-label="La tua domanda" value={q} maxLength={300} onChange={(e) => setQ(e.target.value)} placeholder="Chiedi della posizione" /><Tasto type="submit" icona="invia" aria-label="Invia" disabled={!q.trim() || chatting} /></form></section>}</>}
        <Mosse sans={sans} startFen={setup.fen} at={view ?? moves.length} vai={(n) => setView(n >= moves.length ? null : n)} />
      </Banco></main>
    <Dialogo open={menu} onClose={() => setMenu(false)} title="Opzioni"><label className="spunta"><input type="checkbox" checked={opt.commenti} onChange={(e) => set({ commenti: e.target.checked })} /><span>Commenta le mie mosse</span></label><label className="spunta"><input type="checkbox" checked={opt.guardia} onChange={(e) => set({ guardia: e.target.checked })} /><span>Fermami prima di un errore grave</span></label><label className="spunta"><input type="checkbox" checked={opt.barra} onChange={(e) => set({ barra: e.target.checked })} /><span>Mostra chi sta meglio</span></label>{!over && moves.length > 1 && !amico && <Tasto tono="rosa" icona="bandiera" onClick={() => { setMenu(false); setAsk(true); }}>Abbandona</Tasto>}</Dialogo>
    <Dialogo open={ask} onClose={() => setAsk(false)} title="Vuoi abbandonare?"><div className="fila"><Tasto tono="rosa" onClick={() => { setAsk(false); setResa(true); }}>Abbandono</Tasto><Tasto tono="chiaro" onClick={() => setAsk(false)}>Continuo</Tasto></div></Dialogo></div>;
}
