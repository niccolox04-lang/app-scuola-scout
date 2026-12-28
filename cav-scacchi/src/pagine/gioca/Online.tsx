import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fromUci, replay } from '../../../supabase/functions/_shared/rules.ts';
import { useApp, useSignal } from '../../lib/contesto.tsx';
import { durata, it, maiuscola, MOTIVI, orologio, REAZIONI, tempo, variante } from '../../lib/formato.ts';
import { go } from '../../lib/rotta.ts';
import { invoke, rpc } from '../../lib/supabase.ts';
import { suona, suonaMossa } from '../../lib/suoni.ts';
import type { Card, Color, GameState } from '../../lib/tipi.ts';
import Scacchiera, { type Mark } from '../../scacchiera/Scacchiera.tsx';
import { Dice } from '../../ui/Camillo.tsx';
import { Caricamento, Coriandoli, Dialogo, Giocatore, Guasto, Tasto } from '../../ui/Comuni.tsx';
import { Icona } from '../../ui/Icona.tsx';
import { Banco } from '../allena/Esercizio.tsx';
import { Mosse } from './Mosse.tsx';

const VAL: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };
const materiale = (fen: string) => [...fen.split(' ')[0]].reduce((s, c) => s + (VAL[c.toLowerCase()] ?? 0) * (c === c.toUpperCase() ? 1 : -1), 0);
export default function Online({ id }: { id: string }) {
  const { fail, refresh, toast } = useApp(); const [s, setS] = useState<GameState | null>(null); const [err, setErr] = useState<string | null>(null); const at = useRef(0); const [, tick] = useState(0); const [flip, setFlip] = useState(false); const [view, setView] = useState<number | null>(null); const [pend, setPend] = useState<string | null>(null); const [sending, setSending] = useState(false); const [ask, setAsk] = useState<'resign' | 'draw' | 'report' | null>(null); const [react, setReact] = useState(false); const last = useRef<GameState | null>(null); const beep = useRef(false); const wasActive = useRef(false);
  const take = useCallback((n: GameState) => {
    const o = last.current; if (o && n.id === o.id && n.ply < o.ply && n.status === 'active') return;   // risposta vecchia arrivata tardi
    at.current = performance.now(); if (o) { if (n.ply > o.ply && n.sans.length && (n.fen.split(' ')[1] === n.color)) suonaMossa(n.sans.at(-1)!); const m = n.reactions.filter((r) => !r.mine).at(-1); if (m && m.id !== o.reactions.filter((r) => !r.mine).at(-1)?.id) toast(`${(n.color === 'w' ? n.black : n.white).nickname}: ${REAZIONI[m.code]}`); if (n.ply !== o.ply) { setView(null); setPend(null); } if (n.rematchId && !o.rematchId) go(`/partita/${n.rematchId}`); }
    if (n.status === 'active') wasActive.current = true; else if (wasActive.current) { wasActive.current = false; const w = n.result !== '*' && n.result !== '1/2-1/2' && (n.result === '1-0') === (n.color === 'w'); suona(w ? 'vittoria' : n.result === '1/2-1/2' || n.result === '*' ? 'inizio' : 'sconfitta'); void refresh(); }
    last.current = n; setS(n); setErr(null);
  }, [refresh, toast]);
  const load = useCallback(() => rpc<GameState>('game_state', { p_game: id }).then(take).catch((e) => { if (!last.current) setErr(e.message); }), [id, take]);
  useEffect(() => { void load(); const w = () => { if (!document.hidden) void load(); }; document.addEventListener('visibilitychange', w); return () => document.removeEventListener('visibilitychange', w); }, [load]);
  useSignal(useCallback((x) => { if (x.payload.game === id) void load(); }, [id, load]));
  const live = s?.status === 'active' && s.days === null; const turn = s?.fen.split(' ')[1] as Color | undefined; const mio = s?.status === 'active' && turn === s.color;
  useEffect(() => { if (!s) return; const ms = s.status !== 'active' ? 5000 : live ? (mio ? 6000 : 2500) : 20_000; const t = setInterval(() => { if (!document.hidden && !sending) void load(); }, ms); return () => clearInterval(t); }, [s?.status, live, mio, sending, load]);
  useEffect(() => { if (!live) return; const t = setInterval(() => tick((x) => x + 1), 100); return () => clearInterval(t); }, [live]);
  const pos = useMemo(() => { if (!s) return null; const ms = view === null ? (pend ? [...s.moves, pend] : s.moves) : s.moves.slice(0, view); return { fen: replay(s.fenStart, ms).fen(), last: ms.at(-1) }; }, [s, view, pend]);
  async function send(uci: string) { if (!s) return; setSending(true); setPend(uci); try { take(await invoke<GameState>('play-move', { game: id, uci, ply: s.ply })); } catch (e) { fail(e); setPend(null); void load(); } setSending(false); }
  const act = (a: string) => rpc<GameState>('game_action', { p_game: id, p_action: a }).then(take).catch(fail);
  if (err) return <Guasto testo={err} riprova={load} />; if (!s || !pos) return <Caricamento t="Preparo la scacchiera…" />;
  const opp = s.color === 'w' ? s.black : s.white; const io = s.color === 'w' ? s.white : s.black; const side = (s.color === 'w') !== flip ? 'w' : 'b'; const passed = performance.now() - at.current;
  const clock = (c: Color) => { const ms = (c === 'w' ? s.whiteMs : s.blackMs) ?? 0; return s.status === 'active' && turn === c && s.ply >= 2 ? ms - s.elapsedMs - passed : ms; };
  if (live && turn && s.leftMs - passed < -400 && !sending) { at.current = performance.now(); void load(); }
  const mine = clock(s.color); if (live && mio && mine < 20_000 && s.ply >= 2 && !beep.current) { beep.current = true; suona('tempo'); }
  const won = s.status === 'finished' && s.result !== '*' && s.result !== '1/2-1/2' && (s.result === '1-0') === (s.color === 'w'); const mat = materiale(pos.fen);
  const Riga = ({ c, col }: { c: Card; col: Color }) => { const d = col === 'w' ? mat : -mat; const ms = clock(col); return <div className={`contendente ${turn === col && s.status === 'active' ? 'attivo' : ''}`}><Giocatore c={c} sub={<>{[c.class, c.rating].filter(Boolean).join(' · ')}{d > 0 && ` · +${d}`}{s.variant === 'tre-scacchi' && ` · scacchi ${s.checks[col]}/3`}</>} /><span className="spazio" />{s.days === null ? <span className={`orologio ${ms < 20_000 ? 'poco' : ''}`} role="timer">{orologio(ms)}</span> : turn === col && s.status === 'active' && <span className="orologio lento">{durata(s.leftMs)}</span>}</div>; };
  const marks: Record<string, Mark> = s.variant === 'collina' ? { d4: 'meta', e4: 'meta', d5: 'meta', e5: 'meta' } : {}; const first = live && s.ply < 2;
  const onMove = (m: { uci: string; san: string }) => { suonaMossa(m.san); if (s.days) setPend(m.uci); else void send(m.uci); };
  return <div className="attivita"><header className="guida"><button type="button" className="tondo" aria-label="Torna a Gioca" onClick={() => go('/gioca')}><Icona n="dietro" /></button><span className="guida-t"><b>{tempo(s.tc)}</b><small>{variante(s.variant)}{s.rated ? ', vale per il punteggio' : ', amichevole'}</small></span><button type="button" className="tondo" aria-label="Gira la scacchiera" onClick={() => setFlip(!flip)}><Icona n="gira" /></button></header>
    <main className="att-c">{won && <Coriandoli />}<Banco board={<><Riga c={side === s.color ? opp : io} col={side === 'w' ? 'b' : 'w'} /><Scacchiera fen={pos.fen} side={side} can={mio && !pend && !sending && view === null ? s.color : null} last={pos.last} marks={marks} onMove={onMove} /><Riga c={side === s.color ? io : opp} col={side} /></>}>
      {s.status === 'finished' ? <div className="colonna"><Dice umore={won ? 'festa' : s.result === '1/2-1/2' ? 'sereno' : s.result === '*' ? 'pensa' : 'triste'} vivo><h2>{s.result === '*' ? 'Partita annullata' : won ? 'Hai vinto!' : s.result === '1/2-1/2' ? 'Patta' : 'Hai perso'}</h2><p>{s.result === '*' ? 'Uno dei due non ha mosso in tempo. Il punteggio non cambia.' : `${maiuscola(MOTIVI[s.reason ?? ''] ?? '')}.`}{s.delta ? ` Punteggio ${s.delta > 0 ? '+' : '−'}${Math.abs(s.delta)}.` : ''}</p></Dice>{s.result !== '*' && s.ply > 3 && <Tasto icona="grafico" onClick={() => go(`/analisi/online/${id}`)}>Analizza la partita</Tasto>}{s.tournament ? <Tasto tono="menta" onClick={() => go(`/gioca/torneo/${s.tournament}`)}>Torna al torneo</Tasto> : opp.nickname && (s.rematchOffer === 'other' ? <Tasto tono="menta" onClick={() => act('rematch')}>Accetta la rivincita</Tasto> : <Tasto tono="chiaro" icona="ripeti" disabled={s.rematchOffer === 'me'} onClick={() => act('rematch')}>{s.rematchOffer === 'me' ? 'Rivincita proposta' : 'Proponi la rivincita'}</Tasto>)}<Tasto tono="testo" onClick={() => go('/gioca')}>Nuova partita</Tasto></div>
        : <>{s.drawOffer === 'other' && <div className="foglio offerta"><b>{opp.nickname} propone la patta</b><div className="fila"><Tasto tono="menta" onClick={() => act('draw')}>Accetta</Tasto><Tasto tono="chiaro" onClick={() => act('decline-draw')}>Rifiuta</Tasto></div></div>}
          <p className={`stato ${mio ? 'mio' : ''}`} role="status">{pend && !sending ? `Confermi ${it(replay(s.fenStart, s.moves).move(fromUci(pend)).san)}?` : sending ? 'Invio la mossa…' : mio ? (first ? `Tocca a te: hai ${Math.max(0, Math.ceil((s.leftMs - passed) / 1000))} secondi per iniziare` : 'Tocca a te') : first ? 'Aspetto la prima mossa…' : `Tocca a ${opp.nickname ?? 'l\'avversario'}`}</p>
          {pend && !sending && s.days && <div className="fila"><Tasto tono="menta" onClick={() => send(pend)}>Conferma</Tasto><Tasto tono="chiaro" onClick={() => setPend(null)}>Cambio idea</Tasto></div>}
          <div className="strumenti"><button type="button" onClick={() => setReact(!react)} aria-expanded={react}><Icona n="messaggio" />Saluta</button><button type="button" disabled={s.ply < 2 || s.drawOffer === 'me'} onClick={() => setAsk('draw')}><Icona n="persone" />{s.drawOffer === 'me' ? 'Proposta' : 'Patta'}</button><button type="button" onClick={() => setAsk('resign')}><Icona n="bandiera" />{s.ply < 2 ? 'Annulla' : 'Abbandona'}</button></div></>}
      {(react || s.status === 'finished') && opp.nickname && <div className="fila reazioni">{Object.entries(REAZIONI).filter(([k]) => (s.status === 'finished' ? ['grazie', 'bella', 'rivincita'] : ['ciao', 'fortuna', 'bella', 'ops']).includes(k)).map(([k, t]) => <button type="button" key={k} className="esempio" onClick={() => { setReact(false); rpc('send_reaction', { p_game: id, p_code: k }).then(() => toast(`Inviato: ${t}`)).catch(fail); }}>{t}</button>)}</div>}
      <Mosse sans={s.sans} startFen={s.fenStart} at={view ?? s.ply} vai={(n) => setView(n >= s.ply ? null : n)} />
      {opp.nickname && <button type="button" className="segnala" onClick={() => setAsk('report')}>Segnala {opp.nickname}</button>}
    </Banco></main>
    <Dialogo open={ask === 'resign'} onClose={() => setAsk(null)} title={s.ply < 2 ? 'Annullare la partita?' : 'Vuoi abbandonare?'}><p>{s.ply < 2 ? 'Non cambia il punteggio.' : 'La partita finisce e vince l\'altro.'}</p><div className="fila"><Tasto tono="rosa" onClick={() => { setAsk(null); void act('resign'); }}>{s.ply < 2 ? 'Annulla la partita' : 'Abbandono'}</Tasto><Tasto tono="chiaro" onClick={() => setAsk(null)}>Continuo</Tasto></div></Dialogo>
    <Dialogo open={ask === 'draw'} onClose={() => setAsk(null)} title="Proporre la patta?"><div className="fila"><Tasto onClick={() => { setAsk(null); void act('draw'); }}>Propongo la patta</Tasto><Tasto tono="chiaro" onClick={() => setAsk(null)}>No</Tasto></div></Dialogo>
    <Segnala open={ask === 'report'} onClose={() => setAsk(null)} nick={opp.nickname ?? ''} game={id} /></div>;
}
export function Segnala({ open, onClose, nick, game }: { open: boolean; onClose: () => void; nick: string; game?: string }) {
  const { fail, toast } = useApp(); const send = (r: string) => rpc('report_player', { p_nickname: nick, p_reason: r, p_game: game ?? null }).then(() => { toast('Segnalazione inviata. Grazie.'); onClose(); }).catch(fail);
  return <Dialogo open={open} onClose={onClose} title={`Segnala ${nick}`}><p>Chi gestisce l'app la controllerà. {nick} non saprà chi l'ha inviata.</p><div className="colonna"><Tasto tono="chiaro" onClick={() => send('nickname')}>Nickname offensivo</Tasto><Tasto tono="chiaro" onClick={() => send('motore')}>Si fa aiutare da un motore</Tasto><Tasto tono="chiaro" onClick={() => send('comportamento')}>Comportamento scorretto</Tasto></div></Dialogo>;
}
