import { useEffect, useRef, useState } from 'react';
import { daPuzzle, type Step } from '../../contenuti/cammino.ts';
import { caricaTema, mescola, type Puzzle, TEMI } from '../../contenuti/temi.ts';
import { useApp } from '../../lib/contesto.tsx';
import { orologio } from '../../lib/formato.ts';
import { go } from '../../lib/rotta.ts';
import { rpc } from '../../lib/supabase.ts';
import { suona } from '../../lib/suoni.ts';
import { Camillo } from '../../ui/Camillo.tsx';
import { Caricamento, Coriandoli, Guasto, Tasto } from '../../ui/Comuni.tsx';
import { Icona } from '../../ui/Icona.tsx';
import { Mossa } from './Esercizio.tsx';
import { Guida, salvaErrore } from './Lezione.tsx';

const DURATA = 180_000;
export default function Assalto({ modo }: { modo: 'assalto' | 'sopravvivenza' }) {
  const { fail, refresh } = useApp(); const [fase, setFase] = useState<'via' | 'gioco' | 'fine'>('via'); const [pool, setPool] = useState<[Puzzle, string][] | null>(null); const [err, setErr] = useState<string | null>(null);
  const [i, setI] = useState(0); const [ok, setOk] = useState(0); const [no, setNo] = useState(0); const [left, setLeft] = useState(DURATA); const [res, setRes] = useState<{ xp: number; best: number; isBest: boolean } | null>(null); const end = useRef(0); const over = useRef(false); const score = useRef(0);
  const load = () => { setErr(null); const temi = mescola(TEMI).slice(0, 12); Promise.all(temi.map((t) => caricaTema(t.id).then((l) => l.map((p) => [p, t.id] as [Puzzle, string])))).then((x) => { const all = mescola(x.flat()); const out: [Puzzle, string][] = []; for (let k = 0; k < 90; k++) { const c = 450 + k * 26; const f = all.findIndex(([p]) => Math.abs(p[3] - c) < 70); if (f >= 0) out.push(...all.splice(f, 1)); } setPool(out); }).catch((e) => setErr(e.message)); };
  useEffect(load, []);
  useEffect(() => { if (fase !== 'gioco' || modo !== 'assalto') return; const t = setInterval(() => { const l = end.current - Date.now(); setLeft(l); if (l <= 0) stop(); }, 100); return () => clearInterval(t); }, [fase]);
  function start() { over.current = false; score.current = 0; setOk(0); setNo(0); setI(0); setRes(null); end.current = Date.now() + DURATA; setLeft(DURATA); setFase('gioco'); suona('inizio'); }
  function stop() { if (over.current) return; over.current = true; setFase('fine'); suona(score.current > 5 ? 'vittoria' : 'sconfitta'); rpc<{ xp: number; best: number; isBest: boolean }>('save_record', { p_mode: modo, p_score: score.current }).then((r) => { setRes(r); void refresh(); }).catch(fail); }
  if (err) return <Guasto testo={err} riprova={load} />;
  if (!pool) return <Caricamento t="Scelgo le tattiche…" />;
  if (fase === 'via') return <main className="fine"><Camillo umore="sorpresa" /><h1>{modo === 'assalto' ? 'Assalto' : 'Sopravvivenza'}</h1><p>{modo === 'assalto' ? 'Hai tre minuti. Le tattiche diventano sempre più difficili. Al terzo errore si chiude.' : 'Nessun orologio, ma la difficoltà sale. Al terzo errore si chiude.'}</p><div className="fila centro"><Tasto tono="corallo" icona="lampo" onClick={start}>Via!</Tasto><Tasto tono="chiaro" onClick={() => go('/palestra')}>Indietro</Tasto></div></main>;
  if (fase === 'fine') return <main className="fine">{res?.isBest && ok > 0 && <Coriandoli />}<Camillo umore={ok > 5 ? 'festa' : 'pensa'} /><h1>{ok === 1 ? '1 tattica risolta' : `${ok} tattiche risolte`}</h1><p>{res ? (res.isBest ? 'È il tuo nuovo record!' : `Il tuo record è ${res.best}.`) : 'Salvo il risultato…'} {no > 0 && 'Gli errori ti aspettano nel ripasso.'}</p>{res && <div className="fine-n"><div><b>+{res.xp}</b><span>punti</span></div><div><b>{res.best}</b><span>record</span></div></div>}<div className="fila centro"><Tasto icona="ripeti" onClick={() => { setPool(null); load(); setFase('via'); }}>Ancora</Tasto><Tasto tono="chiaro" onClick={() => go('/palestra')}>Palestra</Tasto></div></main>;
  const cur = pool[i]; if (!cur) { stop(); return null; }
  const step = daPuzzle(cur[0], cur[1], ' ') as Extract<Step, { k: 'mossa' }>;
  const done = (good: boolean) => { if (over.current) return; if (good) { score.current++; setOk((x) => x + 1); } else { void salvaErrore(step); setNo((x) => { if (x + 1 >= 3) setTimeout(stop, 500); return x + 1; }); } setTimeout(() => { if (!over.current) setI((x) => x + 1); }, good ? 350 : 1100); };
  return <div className="attivita corsa"><Guida esci={() => { over.current = true; go('/palestra'); }}>{modo === 'assalto' && <span className={`tempo-g ${left < 20_000 ? 'poco' : ''}`} role="timer">{orologio(left)}</span>}<span className="cuori" aria-label={`${no} errori su 3`}>{[1, 2, 3].map((k) => <Icona key={k} n="cuore" piena={k <= 3 - no} />)}</span><b className="punteggio">{ok}</b></Guida><main className="att-c"><Mossa key={i} s={{ ...step, q: step.side === 'w' ? 'Muove il bianco' : 'Muove il nero' }} esame bloccato={false} aiuto={() => {}} fine={(e) => done(e.ok)} /></main></div>;
}
