import { useState } from 'react';
import { configured } from '../lib/supabase.ts';
import { suona, suonaMossa } from '../lib/suoni.ts';
import { it } from '../lib/formato.ts';
import { Chess } from 'chess.js';
import Scacchiera, { type Mark, Pezzo } from '../scacchiera/Scacchiera.tsx';
import { Camillo } from '../ui/Camillo.tsx';
import { A, Coriandoli, Tasto } from '../ui/Comuni.tsx';
import { Icona, type NomeIcona } from '../ui/Icona.tsx';
import { Veduta } from '../ui/Paesaggio.tsx';
import { LEZIONI, MONDI } from '../contenuti/cammino.ts';

// Matto dell'Opera (Morphy, Parigi 1858), ultima mossa.
const FEN = '1n1Rkb1r/p4ppp/4q3/4p1B1/4P3/8/PPP2PPP/2K5 b k - 1 17';
const PRIMA = '4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 1 16';
const PASSI = ['b3b8', 'd7b8', 'd1d8'];

export default function Anteprima() {
  const [i, setI] = useState(0); const [fen, setFen] = useState(PRIMA); const [last, setLast] = useState<string | null>(null); const [marks, setMarks] = useState<Record<string, Mark>>({}); const [msg, setMsg] = useState<string | null>(null);
  const done = i === 2;
  function onMove(m: { uci: string; san: string; to: string }) {
    if (m.uci !== PASSI[i === 0 ? 0 : 2]) { suona('sbagliato'); setMsg(i === 0 ? `${it(m.san)} lascia respirare il nero. Il colpo giusto sembra una follia…` : `Quasi. Ora il fondo è scoperto: chi può entrarci?`); setMarks({ [m.to]: 'no' }); setTimeout(() => setMarks({}), 500); return; }
    suonaMossa(m.san); const g = new Chess(fen); g.move({ from: m.uci.slice(0, 2), to: m.uci.slice(2, 4) }); setFen(g.fen()); setLast(m.uci);
    if (i === 0) { setMsg('La donna! Il nero deve prenderla.'); setTimeout(() => { const n = g.move({ from: 'd7', to: 'b8' }); suonaMossa(n.san); setFen(g.fen()); setLast('d7b8'); setI(1); setMsg('Adesso finisci tu.'); }, 750); setI(0.5); }
    else { setI(2); setFen(FEN); setMsg(null); suona('vittoria'); }
  }
  return (
    <div className="ante">
      <div className="ante-cielo l3">
        <header className="ante-t"><span className="marchio"><Pezzo p="wP" />CAV-Scacchi</span><A to="/accedi" className="tasto t-chiaro">Accedi</A></header>
        <section className="ante-eroe">
          <div className="ante-testo">
            <h1>{done ? <>Hai appena giocato una mossa di quasi 170 anni fa.</> : <>Matto in due.<br />Ce la fai?</>}</h1>
            {done ? <p>È il finale della partita dell'Opera: Parigi, 1858, Paul Morphy. Impari colpi così in {LEZIONI.length} lezioni, e poi li usi contro i tuoi compagni.</p> : <p>Muove il bianco. Tocca un pezzo e poi la casa dove vuoi portarlo.</p>}
            {msg && <p className="nota" role="status">{msg}</p>}
            <div className="fila"><A to="/registrati" className={`tasto ${done ? 't-menta' : ''}`}>{done ? 'Continua così: registrati' : 'Entra con la mail di scuola'}</A>{!done && i === 0 && <Tasto tono="testo" icona="idea" onClick={() => setMarks({ b3: 'luce', b8: 'luce' })}>Un indizio</Tasto>}</div>
            <p className="piccolo"><Icona n="lucchetto" />Solo per chi ha un'email @lcavour.it</p>
          </div>
          <div className="ante-sc"><Scacchiera fen={fen} can={i === 0 || i === 1 ? 'w' : null} onMove={onMove} last={last} marks={marks} label="Problema: il bianco dà matto in due mosse" /><Camillo umore={done ? 'festa' : msg ? 'sorpresa' : 'sereno'} className="ante-cam" /></div>
        </section>
        <Veduta n={3} className="ante-vista" />
      </div>
      <main>
        <section className="ante-via">
          <h2>Parti da pedone. Arriva in fondo.</h2><p>Il Cammino ha sette mondi, uno per ogni traversa, dal Po fino oltre le nuvole. Un pedone, se arriva all'ottava, diventa quello che vuole.</p>
          <ol>{[...MONDI].map((m) => <li key={m.n} className={`l${m.n} w-${m.colore}`}><Veduta n={m.n} /><div><b aria-hidden="true">{m.n}</b><span>{m.t}<small>{m.s}</small></span></div></li>)}</ol>
        </section>
        <section className="ante-tre">{([['gioca', 'rosa', 'Sfida la scuola', 'Partite dal vivo, oppure a giorni: una mossa tra una lezione e l\'altra. Con tornei, varianti e classifica delle classi.'], ['bersaglio', 'menta', 'Seimila tattiche vere', 'Prese da partite reali, divise per tema e scelte in base a quanto sei forte. I tuoi errori tornano finché non li impari.'], ['idea', 'indaco', 'Un allenatore che spiega', 'Camillo commenta le tue mosse e ti dice perché. Dieci personaggi del mito ti aspettano, dal cane Argo fino ad Atena.']] as [NomeIcona, string, string, string][]).map(([i2, c, t, x]) => <div key={t} className={`w-${c}`}><span className="attr-i"><Icona n={i2} /></span><h3>{t}</h3><p>{x}</p></div>)}</section>
      </main>
      <section className="ante-fine l8"><Veduta n={8} /><div><Camillo umore="festa" corona /><div className="foglio"><h2>Tocca a te muovere</h2><A to="/registrati" className="tasto">Crea il tuo account</A></div></div></section>
      <footer className="ante-piede"><span>Liceo Cavour, Torino</span><A to="/privacy">Privacy</A>{!configured && <span className="err">App non ancora collegata a Supabase</span>}</footer>
      {done && <Coriandoli />}
    </div>
  );
}
