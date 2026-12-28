import { Chess } from 'chess.js';
import { useEffect, useMemo, useRef, useState } from 'react';
import { fromUci } from '../../../supabase/functions/_shared/rules.ts';
import { chiedi } from '../../gioco/allenatore.ts';
import { inSan, nomeAvversario } from '../../gioco/bot.ts';
import { giudica, type Giudizio, precisione, VOTI } from '../../gioco/giudizio.ts';
import { useApp } from '../../lib/contesto.tsx';
import { it } from '../../lib/formato.ts';
import { analyse, type Line, mostraValutazione, winPct } from '../../lib/motore.ts';
import { go } from '../../lib/rotta.ts';
import { rpc } from '../../lib/supabase.ts';
import type { Color, GameState } from '../../lib/tipi.ts';
import Scacchiera from '../../scacchiera/Scacchiera.tsx';
import { Camillo, Dice } from '../../ui/Camillo.tsx';
import { Barra, Caricamento, Guasto, Tasto, Testata, useDati } from '../../ui/Comuni.tsx';
import { Mosse } from './Mosse.tsx';

interface Dati { fen: string; moves: string[]; color: Color; result: string; opp: string }
interface Mossa { san: string; fen: string; uci: string; g: Giudizio; mine: boolean; white: number }
export default function Analisi({ tipo, id }: { tipo: string; id: string }) {
  const { fail, toast } = useApp();
  const { data: d, err, reload } = useDati<Dati>(async () => {
    if (tipo === 'online') { const s = await rpc<GameState>('game_state', { p_game: id }); if (s.status === 'active') throw new Error('Potrai analizzarla quando sarà finita.'); return { fen: s.fenStart, moves: s.moves, color: s.color, result: s.result ?? '*', opp: (s.color === 'w' ? s.black : s.white).nickname ?? 'Account eliminato' }; }
    const s = await rpc<{ fenStart: string; moves: string[]; color: Color; result: string; opponent: string }>('solo_game', { p_id: id }); return { fen: s.fenStart, moves: s.moves, color: s.color, result: s.result, opp: nomeAvversario(s.opponent) };
  }, [tipo, id]);
  const [l, setL] = useState<Mossa[]>([]); const [at, setAt] = useState(0); const [done, setDone] = useState(false); const [ko, setKo] = useState(false); const [lez, setLez] = useState<{ good: string; mistake: string; train: string } | null>(null); const [busy, setBusy] = useState(false); const [nolez, setNolez] = useState(false); const stop = useRef(false);
  useEffect(() => {
    if (!d) return; stop.current = false; const out: Mossa[] = [];
    void (async () => {
      const g = new Chess(d.fen); let before: Line[] = await analyse(g.fen(), { lines: 2, ms: 350, depth: 13 }); if (!before.length && !g.isGameOver()) { setKo(true); return; }
      for (const u of d.moves) {
        if (stop.current) return; const fen = g.fen(); const mover = g.turn(); const m = g.move(fromUci(u)); const next = g.isGameOver() ? [] : await analyse(g.fen(), { lines: 2, ms: 350, depth: 13 }); if (stop.current) return;
        const j = await giudicaVeloce(fen, u, before, next); out.push({ san: m.san, fen, uci: u, g: j, mine: mover === d.color, white: mover === 'w' ? j.cp : -j.cp }); setL([...out]); before = next;
      }
      if (stop.current) return; setDone(true); const bad = errori(out); const first = bad[0]; setAt(first ? out.indexOf(first) + 1 : out.length);
      if (bad.length) rpc<number>('add_reviews', { p_items: bad.slice(0, 6).map((x) => ({ fen: x.fen, solutions: [x.g.best!.uci[0]], line: x.g.best!.uci.slice(0, 6), played: x.san, theme: 'partita' })) }).then((n) => toast(`${n === 1 ? 'Un errore è diventato' : `${n} errori sono diventati`} esercizi di ripasso`)).catch(fail);
    })();
    return () => { stop.current = true; };
  }, [d]);
  const acc = (mine: boolean) => { const x = l.filter((m) => m.mine === mine); return x.length ? Math.round(x.reduce((s, m) => s + precisione(m.g.loss), 0) / x.length) : null; };
  const cur = at > 0 ? l[at - 1] : null; const fen = useMemo(() => { if (!d) return ''; if (cur) return cur.fen; return d.fen; }, [d, cur]);
  if (err) return <Guasto testo={err} riprova={reload} />; if (!d) return <Caricamento />; if (ko) return <Guasto testo="Il motore di analisi non è partito. Controlla la connessione e riprova." riprova={() => location.reload()} />;
  const bad = errori(l); const good = l.filter((m) => m.mine && m.g.voto === 'migliore').length; const won = d.result !== '1/2-1/2' && (d.result === '1-0') === (d.color === 'w');
  async function lezione() {
    setBusy(true); setNolez(false);
    try { const r = await chiedi<{ good: string; mistake: string; train: string }>('review', { color: d!.color, result: won ? 'vinta' : d!.result === '1/2-1/2' ? 'patta' : 'persa', accuracy: String(acc(true) ?? ''), moves: l.map((m) => m.san), moments: bad.slice(0, 6).map((m) => `mossa ${(l.indexOf(m) >> 1) + 1}, ${m.san}: ${VOTI[m.g.voto]}; meglio ${inSan(m.fen, m.g.best!.uci, 4).join(' ')}`) }); if (r.available) setLez(r); else setNolez(true); } catch (e) { fail(e); } setBusy(false);
  }
  const mt = cur?.g; const best = mt?.best?.uci[0];
  return <><Testata t={`Contro ${d.opp}`} s={d.result === '1/2-1/2' ? 'Patta' : won ? 'Vinta' : 'Persa'} indietro="/gioca/storico" />
    {!done && <div className="foglio analizzo" role="status"><Camillo umore="pensa" /><div><b>Rivedo la partita: mossa {l.length} di {d.moves.length}</b><Barra v={l.length} max={d.moves.length} label="Analisi" /></div></div>}
    <div className="ana"><div className="colonna"><Scacchiera fen={fen} side={d.color} last={null} arrows={cur ? [{ from: cur.uci.slice(0, 2), to: cur.uci.slice(2, 4), tone: best === cur.uci ? 'ok' : ['errore', 'grave', 'imprecisa'].includes(cur.g.voto) ? 'no' : 'idea' }, ...(best && best !== cur.uci && !['ottima'].includes(cur.g.voto) ? [{ from: best.slice(0, 2), to: best.slice(2, 4), tone: 'ok' as const }] : [])] : []} /><Grafico l={l} n={d.moves.length} at={at} vai={setAt} side={d.color} /></div>
      <div className="colonna">{cur ? <div className={`giudizio v-${cur.g.voto}`} role="status"><b>{it(cur.san)}<span>{VOTI[cur.g.voto]}</span><i>{mostraValutazione(cur.white)}</i></b><p>{cur.g.testo || 'Mossa giocata.'}</p>{mt?.best && best !== cur.uci && <p className="linea">Seguito migliore: {inSan(cur.fen, mt.best.uci).map(it).join(' ')}</p>}</div> : <Dice><p>Scorri le mosse, oppure tocca il grafico. Freccia verde: la mossa migliore. Freccia rosa: l'errore.</p></Dice>}
        <Mosse sans={l.map((m) => m.san)} startFen={d.fen} at={at} vai={setAt} voti={l.map((m) => (['errore', 'grave', 'imprecisa'].includes(m.g.voto) ? m.g.voto : undefined))} />
        {done && <><div className="fine-n"><div><b>{acc(true)}%</b><span>la tua precisione</span></div><div><b>{acc(false)}%</b><span>{d.opp}</span></div><div><b>{good}</b><span>mosse migliori</span></div></div>
          {bad.length > 0 ? <section className="foglio momenti"><h2>Da rivedere</h2>{bad.slice(0, 6).map((m) => <button type="button" key={l.indexOf(m)} onClick={() => setAt(l.indexOf(m) + 1)}><span className={`etichetta v-${m.g.voto}`}>{VOTI[m.g.voto]}</span>Mossa {(l.indexOf(m) >> 1) + 1}: {it(m.san)}, meglio {it(inSan(m.fen, m.g.best!.uci, 1)[0])}</button>)}<Tasto tono="chiaro" icona="ripeti" onClick={() => go('/palestra/ripasso')}>Allenati su questi</Tasto></section> : <p className="nota ok">Nessun errore serio. Ottima partita.</p>}
          {lez ? <section className="foglio lez"><h2>La lezione di Camillo</h2><h3>Fatto bene</h3><p>{lez.good}</p><h3>L'errore che insegna</h3><p>{lez.mistake}</p><h3>Adesso allena</h3><p>{lez.train}</p></section> : <Tasto icona="idea" attesa={busy} onClick={lezione}>Chiedi una lezione a Camillo</Tasto>}{nolez && <p className="nota">L'allenatore IA non è disponibile adesso. I momenti da rivedere e gli esercizi di ripasso ci sono comunque.</p>}</>}</div></div></>;
}
const errori = (l: Mossa[]) => l.filter((m) => m.mine && m.g.best && ['errore', 'grave'].includes(m.g.voto)).sort((a, b) => b.g.loss - a.g.loss);
/** Riusa l'analisi della posizione successiva invece di rifarla. */
async function giudicaVeloce(fen: string, uci: string, before: Line[], next: Line[]): Promise<Giudizio> { return giudica(fen, uci, { before, dopo: next }); }

/** Andamento della partita: sopra la metà sta meglio chi analizza. */
function Grafico({ l, n, at, vai, side }: { l: Mossa[]; n: number; at: number; vai: (n: number) => void; side: Color }) {
  const y = (cp: number) => 100 - winPct(side === 'w' ? cp : -cp); const pts = [50, ...l.map((m) => y(m.white))]; const w = Math.max(1, n); const path = pts.map((v, i) => `${i ? 'L' : 'M'}${((i / w) * 300).toFixed(1)} ${v.toFixed(1)}`).join('');
  const pick = (e: React.MouseEvent<SVGSVGElement>) => { const r = e.currentTarget.getBoundingClientRect(); vai(Math.max(0, Math.min(l.length, Math.round(((e.clientX - r.left) / r.width) * w)))); };
  return <figure className="grafico"><figcaption>Andamento: in alto stai meglio tu</figcaption><svg viewBox="0 0 300 100" preserveAspectRatio="none" onClick={pick} role="img" aria-label="Grafico dell'andamento della partita"><path className="gr-a" d={`${path}L${(((pts.length - 1) / w) * 300).toFixed(1)} 100L0 100z`} /><line className="gr-m" x1="0" x2="300" y1="50" y2="50" /><path className="gr-l" d={path} />{at > 0 && <line className="gr-q" x1={(at / w) * 300} x2={(at / w) * 300} y1="0" y2="100" />}</svg></figure>;
}
