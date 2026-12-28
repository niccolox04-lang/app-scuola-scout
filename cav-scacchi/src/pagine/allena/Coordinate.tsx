import { useEffect, useRef, useState } from 'react';
import { CASE } from '../../contenuti/geometria.ts';
import { useApp } from '../../lib/contesto.tsx';
import { go } from '../../lib/rotta.ts';
import { rpc } from '../../lib/supabase.ts';
import { suona } from '../../lib/suoni.ts';
import type { Color } from '../../lib/tipi.ts';
import Scacchiera, { type Mark } from '../../scacchiera/Scacchiera.tsx';
import { Camillo } from '../../ui/Camillo.tsx';
import { Coriandoli, Scelte, Tasto } from '../../ui/Comuni.tsx';
import { Guida } from './Lezione.tsx';
import { Banco } from './Esercizio.tsx';

const caso = (not?: string) => { let s; do s = CASE[Math.floor(Math.random() * 64)]; while (s === not); return s; };
export default function Coordinate() {
  const { fail, refresh } = useApp(); const [on, setOn] = useState(false); const [side, setSide] = useState<Color>('w'); const [t, setT] = useState(caso()); const [next, setNext] = useState(caso()); const [n, setN] = useState(0); const [left, setLeft] = useState(30); const [marks, setMarks] = useState<Record<string, Mark>>({}); const [res, setRes] = useState<{ best: number; isBest: boolean; xp: number } | null>(null); const score = useRef(0);
  useEffect(() => { if (!on) return; const e = Date.now() + 30_000; const k = setInterval(() => { const l = Math.max(0, e - Date.now()) / 1000; setLeft(l); if (!l) { clearInterval(k); setOn(false); suona('vittoria'); rpc<typeof res>('save_record', { p_mode: 'coordinate', p_score: score.current }).then((r) => { setRes(r); void refresh(); }).catch(fail); } }, 100); return () => clearInterval(k); }, [on]);
  const start = () => { score.current = 0; setN(0); setLeft(30); setRes(null); setT(caso()); setOn(true); };
  function tap(s: string) { if (!on) return; const ok = s === t; suona(ok ? 'stella' : 'sbagliato'); setMarks({ [s]: ok ? 'ok' : 'no' }); setTimeout(() => setMarks({}), 180); if (ok) { score.current++; setN(score.current); setT(next); setNext(caso(next)); } }
  return <div className="attivita"><Guida esci={() => go('/palestra')}><b className="guida-t">Coordinate</b><span className={`tempo-g ${left < 6 ? 'poco' : ''}`} role="timer">{left.toFixed(1).replace('.', ',')}</span><b className="punteggio">{n}</b></Guida><main className="att-c">{res?.isBest && n > 0 && <Coriandoli />}<Banco board={<Scacchiera fen="8/8/8/8/8/8/8/8 w - - 0 1" side={side} coords={!on} marks={marks} onSquare={tap} />}>
    {on ? <div className="bersaglio" role="status"><b>{t}</b><span>{next}</span></div> : <div className="colonna"><Camillo umore={res ? 'festa' : 'sereno'} /><h2>{res ? `${n} case in 30 secondi` : 'Trova la casa'}</h2><p>{res ? (res.isBest ? 'Nuovo record!' : `Il tuo record è ${res.best}.`) : 'Ti dico un nome, tu tocchi la casa. Chi conosce le case legge più in fretta le mosse.'}</p><Scelte label="Lato" value={side} onChange={setSide} options={[{ v: 'w', t: 'Dal bianco' }, { v: 'b', t: 'Dal nero' }]} /><Tasto onClick={start}>{res ? 'Ancora' : 'Via!'}</Tasto></div>}
  </Banco></main></div>;
}
