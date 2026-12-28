import { useEffect, useRef, useState } from 'react';
import { daPuzzle, type Step } from '../../contenuti/cammino.ts';
import { caricaTema, scegli, seme, tema, TEMI } from '../../contenuti/temi.ts';
import { useApp } from '../../lib/contesto.tsx';
import { go, query } from '../../lib/rotta.ts';
import { rpc } from '../../lib/supabase.ts';
import { Caricamento, Coriandoli, Guasto, Tasto } from '../../ui/Comuni.tsx';
import { Camillo } from '../../ui/Camillo.tsx';
import { Esercizio } from './Esercizio.tsx';
import { Guida, salvaErrore } from './Lezione.tsx';
import type { Stats } from './Palestra.tsx';

/** Stesso esercizio per tutti nello stesso giorno. */
export async function delGiorno(day = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' })) {
  const r = seme(`cav-${day}`); const t = TEMI[Math.floor(r() * TEMI.length)]; const l = (await caricaTema(t.id)).filter((p) => p[3] >= 1000 && p[3] <= 1650);
  return daPuzzle(l[Math.floor(r() * l.length)], t.id);
}
export default function Tattiche({ giorno = false }: { giorno?: boolean }) {
  const { me, fail, refresh } = useApp(); const t = query().get('tema'); const info = t ? tema(t) : null;
  const [s, setS] = useState<Step | null>(null); const [err, setErr] = useState<string | null>(null); const [rating, setRating] = useState(me.ratings.tattiche.rating); const [delta, setDelta] = useState<number | null>(null); const [n, setN] = useState(0); const [fine, setFine] = useState(false); const [serie, setSerie] = useState(0);
  const seen = useRef<Set<string> | null>(null); const offset = useRef(0); const rat = useRef(rating);
  async function load() {
    setErr(null); setS(null); setDelta(null);
    try {
      if (giorno) return setS(await delGiorno());
      if (!seen.current) seen.current = new Set((await rpc<Stats>('puzzle_stats')).seen);
      const th = info?.id ?? TEMI[Math.floor(Math.random() * TEMI.length)].id; const c = rat.current + offset.current;
      const [p] = await scegli(th, 1, c - 130, c + 130, seen.current); seen.current.add(p[0]); setS(daPuzzle(p, th, info ? undefined : undefined)); setN((x) => x + 1);
    } catch (e) { setErr((e as Error).message); }
  }
  useEffect(() => { void load(); return () => { void refresh(); }; }, []);
  function record(ok: boolean) {
    if (s?.k !== 'mossa' || !s.puzzle) return; setSerie(ok ? serie + 1 : 0); offset.current = Math.max(-300, Math.min(300, offset.current + (ok ? 25 : -40)));
    if (!ok) void salvaErrore(s);
    rpc<{ rating: number; delta: number }>('record_puzzle', { p_puzzle: s.puzzle.id, p_theme: s.puzzle.theme, p_rating: s.puzzle.rating, p_ok: ok, p_daily: giorno }).then((r) => { setRating(r.rating); rat.current = r.rating; setDelta(r.delta); }).catch(fail);
  }
  if (err) return <Guasto testo={err} riprova={load} />;
  if (fine) return <main className="fine"><Coriandoli /><Camillo umore="festa" /><h1>Esercizio del giorno finito</h1><p>Domani ne trovi un altro, uguale per tutta la scuola.</p><div className="fila centro"><Tasto onClick={() => go('/palestra/tattiche')}>Altre tattiche</Tasto><Tasto tono="chiaro" onClick={() => go('/palestra')}>Palestra</Tasto></div></main>;
  if (!s) return <Caricamento t="Cerco un esercizio…" />;
  return <div className="attivita"><Guida esci={() => go('/palestra')}><b className="guida-t">{giorno ? 'Esercizio del giorno' : info?.n ?? 'Tattiche'}</b>{serie > 1 && <span className="etichetta">{serie} di fila</span>}<span className="punteggio" role="status">{rating}{delta !== null && delta !== 0 && <i className={delta > 0 ? 'su' : 'giu'}>{delta > 0 ? `+${delta}` : `−${-delta}`}</i>}</span></Guida>
    <main className="att-c"><Esercizio key={n} step={s} subito={record} avanti={() => (giorno ? setFine(true) : void load())} /></main></div>;
}
