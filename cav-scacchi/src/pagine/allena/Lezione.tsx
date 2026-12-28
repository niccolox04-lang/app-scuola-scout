import { useCallback, useEffect, useRef, useState } from 'react';
import { type Livello, prossima, type Stato, type Step, trovaLezione } from '../../contenuti/cammino.ts';
import { useApp } from '../../lib/contesto.tsx';
import { go, query } from '../../lib/rotta.ts';
import { rpc } from '../../lib/supabase.ts';
import { suona } from '../../lib/suoni.ts';
import { Camillo } from '../../ui/Camillo.tsx';
import { Barra, Caricamento, Conta, Coriandoli, Dialogo, Guasto, Tasto, Vuoto } from '../../ui/Comuni.tsx';
import { Icona } from '../../ui/Icona.tsx';
import { Veduta } from '../../ui/Paesaggio.tsx';
import { Esercizio } from './Esercizio.tsx';

/** Barra in alto delle attività a tutto schermo. */
export const Guida = ({ esci, children }: { esci: () => void; children?: React.ReactNode }) => <header className="guida"><button type="button" className="tondo" aria-label="Esci" onClick={esci}><Icona n="chiudi" /></button>{children}</header>;
/** Errori nelle tattiche: finiscono nel ripasso a distanza di giorni. */
export async function salvaErrore(s: Step) {
  if (s.k !== 'mossa' || !s.puzzle) return;
  const { Chess } = await import('chess.js'); const g = new Chess(s.fen); if (s.pre) g.move({ from: s.pre.slice(0, 2), to: s.pre.slice(2, 4), promotion: s.pre[4] });
  await rpc('add_reviews', { p_items: [{ fen: g.fen(), solutions: [s.line[0]], line: s.line.slice(0, 12), theme: s.puzzle.theme }] }).catch(() => {});
}

export default function Lezione({ id }: { id: string }) {
  const { refresh, fail, badge, me } = useApp(); const lez = trovaLezione(id); const esame = id.endsWith('-esame');
  const [lv] = useState<Livello>(() => Math.min(3, Math.max(1, Number(query().get('l')) || 1)) as Livello);
  const [q, setQ] = useState<{ s: Step; again: boolean; key: number }[] | null>(null); const [i, setI] = useState(0); const [good, setGood] = useState(0); const [tot, setTot] = useState(0); const [cuori, setCuori] = useState(3);
  const [err, setErr] = useState<string | null>(null); const [ask, setAsk] = useState(false); const [res, setRes] = useState<{ xp: number; acc: number } | null>(null); const [perso, setPerso] = useState(false); const [saving, setSaving] = useState(false); const [saveErr, setSaveErr] = useState(false); const [run, setRun] = useState(0); const [fila, setFila] = useState(0); const [record, setRecord] = useState(0); const n = useRef(0);
  useEffect(() => { let on = true; setQ(null); setErr(null); setI(0); setGood(0); setTot(0); setCuori(3); setFila(0); setRecord(0); setPerso(false); Promise.resolve(lez?.build(lv)).then((s) => { if (on && s) { setQ(s.map((x) => ({ s: x, again: false, key: n.current++ }))); } }).catch((e) => on && setErr(e.message)); return () => { on = false; }; }, [id, run]);
  const save = useCallback(async (acc: number) => {
    setSaving(true); setSaveErr(false);
    try { const r = await rpc<{ xp: number; badges: string[] }>('complete_lesson', { p_lesson: id, p_level: lv, p_accuracy: acc }); suona('vittoria'); setRes({ xp: r.xp, acc }); badge(r.badges); void refresh(); } catch (e) { fail(e); setSaveErr(true); }
    setSaving(false);
  }, [id, lv]);
  if (!lez) return <Guasto testo="Questa lezione non esiste." riprova={() => go('/')} />;
  if (err) return <Guasto testo={err} riprova={() => setRun(run + 1)} />;
  if (!q) return <Caricamento t="Preparo la lezione…" />;
  const acc = tot ? Math.round((good / tot) * 100) : 100;
  const m = lez.mondo; const mondo = `l${m.n} w-${m.colore}`; const donna = id === 't8-esame';
  if (res) return (
    <main className={`fine traguardo ${mondo}`}><Coriandoli />
      <div className="tr-scena"><Veduta n={m.n} /><Camillo umore="festa" corona={donna} /></div>
      <h1>{donna ? 'Promozione!' : esame ? 'Esame superato!' : res.acc === 100 ? 'Lezione perfetta!' : 'Lezione finita!'}</h1>
      <p>{donna ? 'Il pedone è arrivato in fondo ed è diventato donna: il pezzo più forte della scacchiera.' : lez.n}</p>
      <div className="stelle-g" role="img" aria-label={`Livello ${lv} di 3`}>{[1, 2, 3].map((k) => <Icona key={k} n="stella" piena={k <= lv} />)}</div>
      <div className="fine-n"><div className="fn-oro"><span>Punti</span><b>+<Conta a={res.xp} /></b></div><div className="fn-menta"><span>Precisione</span><b><Conta a={res.acc} />%</b></div>{record > 1 && <div className="fn-rosa"><span>Di fila</span><b><Conta a={record} /></b></div>}</div>
      <div className="colonna fine-t"><Tasto largo autoFocus onClick={() => rpc<Stato>('path_state').then((s) => go(`/lezione/${prossima(s, me.startWorld).id}?l=${Math.min(3, (s[prossima(s, me.startWorld).id]?.level ?? 0) + 1)}`)).catch(fail)}>Prossima lezione</Tasto><Tasto largo tono="chiaro" onClick={() => go('/')}>Torna al Cammino</Tasto></div>
    </main>
  );
  if (perso) return <main className="fine"><Vuoto umore="triste" azione={<div className="fila centro"><Tasto icona="ripeti" onClick={() => setRun(run + 1)}>Riprova l'esame</Tasto><Tasto tono="chiaro" onClick={() => go('/')}>Torna al Cammino</Tasto></div>}>Tre errori: per oggi l'esame ha vinto lui. Ripassa una lezione di questo mondo e torna, le domande cambiano ogni volta.</Vuoto></main>;
  if (saving || saveErr || i >= q.length) return saveErr ? <Guasto testo="Hai finito la lezione, ma non riesco a salvarla." riprova={() => save(acc)} /> : <Caricamento t="Salvo i tuoi progressi…" />;
  const cur = q[i];
  function next(ok: boolean) {
    const isIdea = cur.s.k === 'idea'; let list = q!; let g = good, t = tot;
    if (!isIdea && !cur.again) { t++; if (ok) g++; setTot(t); setGood(g); }
    if (!isIdea) { const f = ok ? fila + 1 : 0; setFila(f); setRecord((r) => Math.max(r, f)); }
    if (!ok && !isIdea) {
      void salvaErrore(cur.s);
      if (esame) { const c = cuori - 1; setCuori(c); if (c <= 0) { suona('sconfitta'); return setPerso(true); } }
      else if (!cur.again && cur.s.k !== 'gioca') { list = [...q!, { s: cur.s, again: true, key: n.current++ }]; setQ(list); }   // torna una volta alla fine
    }
    if (i + 1 >= list.length) void save(t ? Math.round((g / t) * 100) : 100);
    setI(i + 1);
  }
  return <div className={`attivita colorata ${mondo}`}><Guida esci={() => (i > 0 ? setAsk(true) : go('/'))}><Barra v={i} max={q.length} label="Avanzamento della lezione" />{fila > 1 && <span key={fila} className="di-fila"><Icona n="fiamma" piena />{fila}<span className="sr"> giuste di fila</span></span>}{esame ? <span className="cuori" aria-label={`${cuori} errori ancora possibili`}>{[1, 2, 3].map((k) => <Icona key={k} n="cuore" piena={k <= cuori} />)}</span> : cur.again && <span className="etichetta">Di nuovo</span>}</Guida>
    <main className="att-c"><Esercizio key={cur.key} step={cur.s} esame={esame} avanti={next} /></main>
    <Dialogo open={ask} onClose={() => setAsk(false)} title="Vuoi uscire?"><p>Questa lezione ricomincerà da capo.</p><div className="fila"><Tasto onClick={() => setAsk(false)}>Continuo</Tasto><Tasto tono="chiaro" onClick={() => go('/')}>Esci</Tasto></div></Dialogo></div>;
}
