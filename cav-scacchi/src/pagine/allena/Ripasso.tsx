import { useState } from 'react';
import type { Step } from '../../contenuti/cammino.ts';
import { tema } from '../../contenuti/temi.ts';
import { useApp } from '../../lib/contesto.tsx';
import { it, plurale, quando } from '../../lib/formato.ts';
import { go } from '../../lib/rotta.ts';
import { rpc } from '../../lib/supabase.ts';
import { inSan } from '../../gioco/bot.ts';
import { Camillo } from '../../ui/Camillo.tsx';
import { Barra, Caricamento, Coriandoli, Guasto, Tasto, useDati, Vuoto } from '../../ui/Comuni.tsx';
import { Esercizio } from './Esercizio.tsx';
import { Guida } from './Lezione.tsx';
import type { Reviews } from './Palestra.tsx';

export default function Ripasso() {
  const { fail, refresh } = useApp(); const { data: r, err, reload } = useDati(() => rpc<Reviews>('my_reviews'), []); const [i, setI] = useState(0); const [xp, setXp] = useState(0);
  if (err) return <Guasto testo={err} riprova={reload} />;
  if (!r) return <Caricamento />;
  const again = () => { setI(0); setXp(0); void refresh(); reload(); };
  if (!r.due.length) return <main className="fine"><Vuoto umore="festa" azione={<div className="fila centro"><Tasto onClick={() => go(r.learning ? '/palestra/tattiche' : '/gioca')}>{r.learning ? 'Fai qualche tattica' : 'Gioca una partita'}</Tasto><Tasto tono="chiaro" onClick={() => go('/palestra')}>Palestra</Tasto></div>}>{r.learning ? `Niente da ripassare adesso. Il prossimo esercizio torna ${r.nextAt ? quando(r.nextAt) : 'presto'}.` : 'Qui arrivano i tuoi errori: quelli delle tattiche e quelli che trovi analizzando le partite. Tornano dopo 1, 3, 7 e 21 giorni, finché non li impari.'}{r.learned > 0 && ` Ne hai già imparati ${r.learned}.`}</Vuoto></main>;
  if (i >= r.due.length) return <main className="fine"><Coriandoli /><Camillo umore="festa" /><h1>Ripasso finito</h1><p>{plurale(r.due.length, 'esercizio ripassato', 'esercizi ripassati')}, {xp} punti guadagnati.</p><div className="fila centro"><Tasto onClick={again}>Controlla se ce ne sono altri</Tasto><Tasto tono="chiaro" onClick={() => go('/palestra')}>Palestra</Tasto></div></main>;
  const c = r.due[i]; const t = tema(c.theme); const line = c.line.length % 2 ? c.line : c.line.slice(0, -1); const inGame = c.theme === 'partita';
  const step: Step = { k: 'mossa', fen: c.fen, side: c.fen.split(' ')[1] as 'w', line: inGame || !line.length ? [c.solutions[0]] : line, alt: c.solutions.slice(1), q: inGame ? `Nella tua partita hai giocato ${c.played ? it(c.played) : 'altro'}. Che cosa era meglio?` : 'Questa l\'avevi sbagliata. E adesso?', why: inGame ? `Il seguito migliore: ${inSan(c.fen, c.line).map(it).join(' ')}.` : t && `${t.n}. ${t.d}`, hint: t?.hint ?? 'Controlla prima scacchi, catture e minacce.' };
  return <div className="attivita"><Guida esci={() => go('/palestra')}><Barra v={i} max={r.due.length} label="Avanzamento del ripasso" /><span className="etichetta">{['Nuovo', '1 volta', '2 volte', '3 volte', '4 volte'][c.box]}</span></Guida><main className="att-c"><Esercizio key={c.id} step={step} subito={(ok) => { rpc<{ xp: number }>('answer_review', { p_id: c.id, p_ok: ok }).then((x) => setXp((y) => y + x.xp)).catch(fail); }} avanti={() => setI(i + 1)} /></main></div>;
}
