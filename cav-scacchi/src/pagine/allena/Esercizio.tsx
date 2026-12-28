import { Chess } from 'chess.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fromUci } from '../../../supabase/functions/_shared/rules.ts';
import type { Step } from '../../contenuti/cammino.ts';
import { fenPezzo, mosse } from '../../contenuti/geometria.ts';
import { mescola } from '../../contenuti/temi.ts';
import { descrivi } from '../../gioco/giudizio.ts';
import { it, PEZZO } from '../../lib/formato.ts';
import { analyse, preload } from '../../lib/motore.ts';
import { suona, suonaMossa } from '../../lib/suoni.ts';
import Scacchiera, { type Arrow, type Mark } from '../../scacchiera/Scacchiera.tsx';
import { Camillo, Dice } from '../../ui/Camillo.tsx';
import { Tasto } from '../../ui/Comuni.tsx';
import { Icona } from '../../ui/Icona.tsx';

const VUOTA = '8/8/8/8/8/8/8/8 w - - 0 1';
const after = (fen: string, u: string) => { const g = new Chess(fen); const m = g.move(fromUci(u)); return { fen: g.fen(), san: m.san, mate: g.isCheckmate(), check: g.isCheck() }; };
export interface Esito { ok: boolean; testo: string }
interface P<S> { s: S; fine: (e: Esito) => void; esame?: boolean; bloccato: boolean; aiuto: () => void }
type K<T extends Step['k']> = Extract<Step, { k: T }>;

/** Tavolo di lavoro: scacchiera da una parte, testo e comandi dall'altra. */
export const Banco = ({ board, children, sopra }: { board: React.ReactNode; children: React.ReactNode; sopra?: React.ReactNode }) => (
  <div className="banco"><div className="banco-sc">{sopra}{board}</div><div className="banco-la">{children}</div></div>
);

function Aiuti({ hint, soluzione, usa }: { hint?: string; soluzione?: () => void; usa: () => void }) {
  const [on, setOn] = useState(false);
  return <div className="aiuti">{on && hint && <p className="nota">{hint}</p>}<div className="fila">{hint && !on && <Tasto tono="testo" icona="idea" onClick={() => { setOn(true); usa(); }}>Un indizio</Tasto>}{soluzione && <Tasto tono="testo" icona="occhio" onClick={soluzione}>Mostra la soluzione</Tasto>}</div></div>;
}

/** Trova la mossa: anche tattiche a più mosse, con le risposte dell'avversario. */
export function Mossa({ s, fine, esame, bloccato, aiuto }: P<K<'mossa'>>) {
  const [fen, setFen] = useState(s.fen); const [last, setLast] = useState<string | null>(null); const [i, setI] = useState(0); const [err, setErr] = useState(0);
  const [marks, setMarks] = useState<Record<string, Mark>>({}); const [arrows, setArrows] = useState<Arrow[]>([]); const [ready, setReady] = useState(!s.pre); const [msg, setMsg] = useState(''); const [chiuso, setChiuso] = useState(false);
  const timers = useRef<number[]>([]); const later = (f: () => void, ms: number) => { timers.current.push(window.setTimeout(f, ms)); };
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  useEffect(() => { if (s.pre) later(() => { const a = after(s.fen, s.pre!); suonaMossa(a.san); setFen(a.fen); setLast(s.pre!); setReady(true); }, 550); }, []);
  const tone = (a: Arrow[]) => setArrows(a);
  const show = i === 0 && s.arrow && ready && !chiuso ? [{ from: s.line[0].slice(0, 2), to: s.line[0].slice(2, 4), tone: 'ok' as const }] : arrows;

  function end(ok: boolean) { setChiuso(true); fine({ ok, testo: s.why ?? '' }); }
  function good(u: string, f: string) {
    const a = after(f, u); suonaMossa(a.san); setFen(a.fen); setLast(u); setMarks({ [u.slice(2, 4)]: 'ok' }); setMsg('');
    const reply = s.line[i + 1];
    if (a.mate || !reply) { suona('giusto'); return end(err === 0); }
    setReady(false);
    later(() => { const b = after(a.fen, reply); suonaMossa(b.san); setFen(b.fen); setLast(reply); setMarks({}); setI(i + 2); setReady(true); setMsg('Giusto, continua.'); }, 600);
  }
  function onMove(m: { uci: string; from: string; to: string }) {
    const a = after(fen, m.uci);
    const ok = m.uci === s.line[i] || a.mate || (i === 0 && (s.alt?.includes(m.uci) || (s.any === 'scacco' && a.check)));
    if (ok) { if (i === 0 && m.uci !== s.line[0]) { const g = after(fen, m.uci); suonaMossa(g.san); suona('giusto'); setFen(g.fen); setLast(m.uci); setMarks({ [m.to]: 'ok' }); return end(err === 0); } return good(m.uci, fen); }
    suona('sbagliato'); const back = fen; const prev = last; setErr(err + 1); aiuto(); setReady(false);
    setFen(a.fen); setLast(m.uci); setMarks({ [m.to]: 'no' });
    if (esame) { const sol = after(back, s.line[i]); later(() => { setFen(back); setLast(prev); setMarks({}); tone([{ from: s.line[i].slice(0, 2), to: s.line[i].slice(2, 4), tone: 'ok' }]); setChiuso(true); fine({ ok: false, testo: `La mossa giusta era ${it(sol.san)}. ${s.why ?? ''}` }); }, 650); return; }
    setMsg(`${it(a.san)} non basta. Riprova.`);
    later(() => { setFen(back); setLast(prev); setMarks({}); setReady(true); }, 750);
  }
  function solve() { aiuto(); setErr(err + 1); setReady(false); let f = fen; s.line.slice(i).forEach((u, k) => later(() => { const a = after(f, u); f = a.fen; suonaMossa(a.san); setFen(a.fen); setLast(u); setMarks({ [u.slice(2, 4)]: 'ok' }); if (k === s.line.length - i - 1) { setChiuso(true); fine({ ok: false, testo: `${s.why ?? ''} Mossa chiave: ${it(after(fen, s.line[i]).san)}, che ${descrivi(fen, s.line[i])}.` }); } }, 250 + k * 800)); }
  return (
    <Banco board={<Scacchiera fen={fen} side={s.side} can={ready && !chiuso && !bloccato ? s.side : null} last={last} marks={marks} arrows={show} onMove={onMove} />}>
      <Dice umore={err ? 'pensa' : chiuso ? 'festa' : 'sereno'}><h2>{s.q}</h2>{!s.arrow && <p className="turno"><span className={`pallino ${s.side}`} />Giochi col {s.side === 'w' ? 'bianco' : 'nero'}{s.line.length > 1 ? ', più mosse' : ''}</p>}</Dice>
      {msg && !chiuso && <p className={`nota ${err ? 'no' : 'ok'}`} role="status">{msg}</p>}
      {!chiuso && !esame && !s.arrow && ready && <Aiuti hint={s.hint} usa={aiuto} soluzione={err > 0 ? solve : undefined} />}
    </Banco>
  );
}

function Casa({ s, fine, esame, aiuto }: P<K<'casa'>>) {
  const [marks, setMarks] = useState<Record<string, Mark>>(Object.fromEntries((s.muri ?? []).map((m) => [m, 'muro' as Mark]))); const [err, setErr] = useState(0); const [end, setEnd] = useState(false);
  const found = s.ok.filter((q) => marks[q] === 'ok').length;
  function tap(q: string) {
    if (end || marks[q]) return;
    if (s.ok.includes(q)) { const m = { ...marks, [q]: 'ok' as Mark }; setMarks(m); suona('stella'); if (s.ok.every((x) => m[x] === 'ok')) { setEnd(true); suona('giusto'); fine({ ok: err === 0, testo: s.why ?? '' }); } return; }
    suona('sbagliato'); setErr(err + 1); aiuto(); setMarks({ ...marks, [q]: 'no' });
    if (esame || err >= 2) { setEnd(true); setMarks({ ...marks, [q]: 'no', ...Object.fromEntries(s.ok.map((x) => [x, 'ok' as Mark])) }); fine({ ok: false, testo: `${s.ok.length === 1 ? `Era ${s.ok[0]}` : `Erano ${s.ok.join(', ')}`}. ${s.why ?? ''}` }); }
    else setTimeout(() => setMarks((m) => { const n = { ...m }; if (n[q] === 'no') delete n[q]; return n; }), 700);
  }
  return <Banco board={<Scacchiera fen={s.fen ?? VUOTA} side={s.side} marks={marks} onSquare={tap} coords={s.coords ?? true} />}><Dice umore={err && !end ? 'pensa' : 'sereno'}><h2>{s.q}</h2>{s.ok.length > 1 && <p>Trovate {found} su {s.ok.length}</p>}</Dice>{!end && !esame && <Aiuti hint={s.hint} usa={aiuto} />}</Banco>;
}

function Raccogli({ s, fine, esame, aiuto }: P<K<'raccogli'>>) {
  const [pos, setPos] = useState(s.from); const [left, setLeft] = useState(s.stelle); const [n, setN] = useState(0); const [err, setErr] = useState(0); const [end, setEnd] = useState(false);
  const max = s.min + 3; const marks: Record<string, Mark> = Object.fromEntries([...left.map((q) => [q, 'stella']), ...s.muri.map((q) => [q, 'muro'])]);
  const reset = () => { setPos(s.from); setLeft(s.stelle); setN(0); };
  function onMove(m: { to: string }) {
    const l = left.filter((q) => q !== m.to); const k = n + 1; setPos(m.to); setN(k); if (l.length < left.length) suona('stella'); else suona('mossa'); setLeft(l);
    if (!l.length) { setEnd(true); suona('giusto'); return fine({ ok: err === 0, testo: k === s.min ? 'Percorso perfetto!' : `Fatto in ${k} mosse. Si poteva in ${s.min}.` }); }
    if (k >= max) { setErr(err + 1); aiuto(); suona('sbagliato'); if (esame) { setEnd(true); return fine({ ok: false, testo: `Il percorso migliore era di ${s.min} mosse.` }); } setTimeout(reset, 700); }
  }
  return <Banco board={<Scacchiera fen={fenPezzo(s.p, pos)} dests={end ? {} : { [pos]: mosse(s.p, pos, s.muri) }} marks={marks} onMove={onMove} />}><Dice umore={end ? 'festa' : err ? 'pensa' : 'sereno'}><h2>{s.q}</h2><p>Mosse: {n}. Hai al massimo {max} mosse.</p></Dice>{!end && !esame && <div className="fila"><Aiuti hint={s.hint} usa={aiuto} />{n > 0 && <Tasto tono="testo" icona="ripeti" onClick={reset}>Da capo</Tasto>}</div>}</Banco>;
}

function Scelta({ s, fine, esame }: P<K<'scelta'>>) {
  const [pick, setPick] = useState<number | null>(null); void esame;
  const body = <div className="opzioni">{s.opt.map((o, i) => <button type="button" key={o} disabled={pick !== null} className={pick === null ? '' : i === s.ok ? 'giusta' : i === pick ? 'sbagliata' : 'spenta'} onClick={() => { setPick(i); suona(i === s.ok ? 'giusto' : 'sbagliato'); fine({ ok: i === s.ok, testo: s.why }); }}><span>{i + 1}</span>{o}</button>)}</div>;
  useEffect(() => { const k = (e: KeyboardEvent) => { const i = Number(e.key) - 1; if (pick === null && s.opt[i]) document.querySelectorAll<HTMLButtonElement>('.opzioni button')[i]?.click(); }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [pick]);
  if (!s.fen) return <div className="solo"><Dice umore={pick === null ? 'pensa' : pick === s.ok ? 'festa' : 'triste'}><h2>{s.q}</h2></Dice>{body}</div>;
  return <Banco board={<Scacchiera fen={s.fen} side={s.side} marks={s.marks} coords={!s.marks} />}><Dice umore={pick === null ? 'pensa' : pick === s.ok ? 'festa' : 'triste'}><h2>{s.q}</h2></Dice>{body}</Banco>;
}

function Coppie({ s, fine }: P<K<'coppie'>>) {
  const L = useMemo(() => mescola(s.pairs.map((p) => p[0])), [s]), R = useMemo(() => mescola(s.pairs.map((p) => p[1])), [s]);
  const [a, setA] = useState<string | null>(null); const [done, setDone] = useState<string[]>([]); const [bad, setBad] = useState<string | null>(null); const [err, setErr] = useState(0);
  function right(r: string) {
    if (!a) return; const p = s.pairs.find((x) => x[0] === a)!;
    if (p[1] === r) { const d = [...done, a]; setDone(d); setA(null); suona('stella'); if (d.length === s.pairs.length) { suona('giusto'); fine({ ok: err === 0, testo: s.pairs.map((x) => `${x[0]}: ${x[1]}`).join('. ') + '.' }); } }
    else { setErr(err + 1); setBad(r); suona('sbagliato'); setTimeout(() => setBad(null), 500); }
  }
  return <div className="solo"><Dice><h2>{s.q}</h2><p>Tocca a sinistra, poi a destra.</p></Dice><div className="coppie"><div>{L.map((x) => <button type="button" key={x} disabled={done.includes(x)} aria-pressed={a === x} onClick={() => setA(x)}>{x}</button>)}</div><div>{R.map((x) => <button type="button" key={x} disabled={done.some((d) => s.pairs.find((p) => p[0] === d)![1] === x)} className={bad === x ? 'sbagliata' : ''} onClick={() => right(x)}>{x}</button>)}</div></div></div>;
}

/** Finale da giocare contro il motore: se butti via il risultato, si torna indietro. */
export function Gioca({ s, fine, aiuto }: P<K<'gioca'>>) {
  const g = useRef(new Chess(s.fen)); const [fen, setFen] = useState(s.fen); const [last, setLast] = useState<string | null>(null); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(''); const [err, setErr] = useState(0); const [end, setEnd] = useState(false); const [n, setN] = useState(0);
  const alive = useRef(true); useEffect(() => { alive.current = true; preload(); return () => { alive.current = false; }; }, []);
  const show = () => { setFen(g.current.fen()); const h = g.current.history({ verbose: true }).at(-1); setLast(h ? h.from + h.to : null); };
  const win = (testo: string) => { setEnd(true); suona('vittoria'); fine({ ok: err === 0, testo }); };
  const bad = (t: string, undo: number) => { setErr((e) => e + 1); aiuto(); suona('sbagliato'); setMsg(t); setTimeout(() => { if (!alive.current) return; for (let i = 0; i < undo; i++) g.current.undo(); show(); setBusy(false); }, 1300); };
  async function onMove(m: { uci: string; promotion?: string }) {
    const c = g.current; const mv = c.move(fromUci(m.uci)); suonaMossa(mv.san); show(); setMsg(''); setBusy(true); const k = n + 1;
    if (s.goal === 'promo' && m.promotion) { if (!c.isGameOver() || c.isCheckmate()) { const r = (await analyse(c.fen(), { ms: 500, depth: 12 }))[0]; if (!alive.current) return; if (!r || -r.cp > 200) return win('Pedone promosso: con questo vantaggio la partita è vinta.'); return bad('Hai promosso, ma il pezzo si perde subito. Torniamo indietro.', 1); } }
    if (c.isCheckmate()) return win('Scacco matto!');
    if (c.isDraw()) return s.goal === 'draw' ? win('Patta raggiunta!') : bad(c.isStalemate() ? 'Stallo: è patta! Lascia sempre una casa al re.' : 'Così è patta. Torniamo indietro.', 1);
    const r = (await analyse(c.fen(), { ms: 700, depth: 16 }))[0]; if (!alive.current) return;
    const mine = r ? -r.cp : 0;
    if (r && s.goal === 'draw' && mine < -350) return bad('Così perdi il finale. Riprova da qui.', 1);
    if (r && s.goal !== 'draw' && mine < 150) return bad('Così la vittoria scappa via. Riprova da qui.', 1);
    const u = r?.uci[0] ?? (() => { const x = c.moves({ verbose: true })[0]; return x.from + x.to + (x.promotion ?? ''); })();
    setTimeout(() => { if (!alive.current) return; const b = c.move(fromUci(u)); suonaMossa(b.san); show(); setN(k); setBusy(false);
      if (s.goal === 'draw') { if (c.isDraw() || k >= (s.keep ?? 12)) return win('Hai tenuto la patta.'); if (c.isCheckmate()) return bad('Matto! Riprova da qui.', 2); }
      else if (c.isDraw()) return bad('Così è patta. Torniamo indietro.', 2);
      else if (c.moves().length && !new RegExp('[QRBNP]').test(c.fen().split(' ')[0].replace(/[a-z]/g, '')) && s.side === 'w') return bad('Hai perso il pezzo che ti serviva. Torniamo indietro.', 2); }, 350);
  }
  const reset = () => { g.current = new Chess(s.fen); show(); setN(0); setMsg(''); setBusy(false); };
  return <Banco board={<Scacchiera fen={fen} side={s.side} can={!busy && !end ? s.side : null} last={last} onMove={onMove} />}><Dice umore={end ? 'festa' : busy ? 'pensa' : 'sereno'}><h2>{s.q}</h2><p>{s.goal === 'draw' ? `Mosse tenute: ${n} su ${s.keep}` : `Mosse giocate: ${n}`}</p></Dice>{msg && <p className="nota no" role="status">{msg}</p>}{!end && <div className="fila"><Aiuti hint={s.hint} usa={aiuto} /><Tasto tono="testo" icona="ripeti" onClick={reset}>Da capo</Tasto></div>}</Banco>;
}

const Idea = ({ s, avanti }: { s: K<'idea'>; avanti: () => void }) => {
  const txt = <><Dice><h2>{s.t}</h2><p>{s.x}</p></Dice></>;
  return <>{s.fen ? <Banco board={<Scacchiera fen={s.fen} side={s.side} arrows={s.arrows} marks={s.marks} />}>{txt}</Banco> : <div className="solo grande"><Camillo />
    <div><h2>{s.t}</h2><p>{s.x}</p></div></div>}<Piede><Tasto autoFocus onClick={avanti}>Ho capito</Tasto></Piede></>;
};
export const Piede = ({ children, tono }: { children: React.ReactNode; tono?: 'ok' | 'no' }) => <footer className={`piede ${tono ?? ''}`}><div>{children}</div></footer>;

/** Un passo della lezione. `avanti(ok)` arriva dopo che chi si allena ha letto il risultato. */
export function Esercizio({ step, esame, avanti, subito }: { step: Step; esame?: boolean; avanti: (ok: boolean) => void; subito?: (ok: boolean) => void }) {
  const [e, setE] = useState<Esito | null>(null); const helped = useRef(false);
  const fine = useCallback((x: Esito) => { const ok = x.ok; setE({ ...x, ok }); subito?.(ok); }, [subito]);
  const aiuto = useCallback(() => { helped.current = true; }, []);
  if (step.k === 'idea') return <Idea s={step} avanti={() => avanti(true)} />;
  const p = { fine, esame, bloccato: Boolean(e), aiuto };
  return <>
    {step.k === 'mossa' ? <Mossa s={step} {...p} /> : step.k === 'casa' ? <Casa s={step} {...p} /> : step.k === 'raccogli' ? <Raccogli s={step} {...p} /> : step.k === 'scelta' ? <Scelta s={step} {...p} /> : step.k === 'coppie' ? <Coppie s={step} {...p} /> : <Gioca s={step} {...p} />}
    {e && <Piede tono={e.ok ? 'ok' : 'no'}><span className="piede-i"><Icona n={e.ok ? 'fatto' : 'idea'} /></span><div role="status"><b>{e.ok ? (helped.current ? 'Giusto' : ['Perfetto!', 'Esatto!', 'Che colpo!', 'Così si fa!'][Math.floor(e.testo.length % 4)]) : esame ? 'Non era questa' : 'Ora la sai'}</b>{e.testo && <p>{e.testo}</p>}</div><Tasto tono={e.ok ? 'menta' : 'rosa'} autoFocus onClick={() => avanti(e.ok)}>Continua</Tasto></Piede>}
  </>;
}
export const nomePezzo = (p: string) => PEZZO[p];
