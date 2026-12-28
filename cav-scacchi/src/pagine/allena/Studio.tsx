import { useState } from 'react';
import { type Livello, type Step, trovaLezione } from '../../contenuti/cammino.ts';
import { APERTURE, FINALI } from '../../contenuti/repertorio.ts';
import { Chess } from 'chess.js';
import { go } from '../../lib/rotta.ts';
import { Camillo } from '../../ui/Camillo.tsx';
import { Barra, Coriandoli, Guasto, Tasto } from '../../ui/Comuni.tsx';
import { Esercizio } from './Esercizio.tsx';
import { Guida } from './Lezione.tsx';

/** Studio libero di un'apertura o di un finale, fuori dal Cammino. */
export default function Studio({ tipo, id }: { tipo: 'aperture' | 'finali'; id?: string }) {
  const ap = APERTURE.find((a) => a.id === id), fi = FINALI.find((f) => f.id === id); const [lv, setLv] = useState<Livello>(1); const [k, setK] = useState(0);
  const make = (l: Livello): Step[] => (tipo === 'aperture' && ap ? (trovaLezione(`t6-${ap.id}`)!.build(l) as Step[]) : fi ? [{ k: 'gioca', q: fi.g === 'mate' ? 'Dai scacco matto' : fi.g === 'promo' ? 'Promuovi il pedone' : `Tieni la patta per ${fi.k} mosse`, fen: fi.f, side: fi.f.split(' ')[1] as 'w', goal: fi.g, keep: fi.k, hint: fi.t }] : []);
  const [steps, setSteps] = useState<Step[]>(() => make(1)); const [i, setI] = useState(0); const [bad, setBad] = useState(0);
  if (!steps.length) return <Guasto testo="Non trovo questo allenamento." riprova={() => go('/palestra')} />;
  const restart = (l: Livello) => { setLv(l); setSteps(make(l)); setI(0); setBad(0); setK(k + 1); };
  if (i >= steps.length) {
    const g = new Chess(); ap?.m.forEach(([s]) => g.move(s));
    return <main className="fine">{!bad && <Coriandoli />}<Camillo umore={bad ? 'sereno' : 'festa'} /><h1>{ap ? (lv === 1 ? 'Ora provala a memoria' : bad ? 'Ci sei quasi' : 'La sai a memoria!') : 'Finale riuscito!'}</h1>{ap && <p>{lv === 1 ? 'Hai visto tutte le mosse. Adesso senza frecce.' : bad ? `${bad} mosse da rivedere.` : 'Mettila subito in pratica.'}</p>}<div className="fila centro">{ap ? <>{(lv === 1 || bad > 0) && <Tasto onClick={() => restart(2)}>A memoria</Tasto>}<Tasto tono={lv === 1 || bad ? 'chiaro' : 'menta'} onClick={() => go(`/gioca/solo?contro=maestro&fen=${encodeURIComponent(g.fen())}&colore=${ap.c}`)}>Continua contro Camillo</Tasto></> : <Tasto icona="ripeti" onClick={() => restart(1)}>Rigioca</Tasto>}<Tasto tono="chiaro" onClick={() => go('/palestra')}>Palestra</Tasto></div></main>;
  }
  return <div className="attivita"><Guida esci={() => go('/palestra')}><b className="guida-t">{ap?.n ?? fi?.n}</b>{steps.length > 1 && <Barra v={i} max={steps.length} label="Avanzamento" />}</Guida><main className="att-c"><Esercizio key={`${k}-${i}`} step={steps[i]} avanti={(ok) => { if (!ok) setBad(bad + 1); setI(i + 1); }} /></main></div>;
}
