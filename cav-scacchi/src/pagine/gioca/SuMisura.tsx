import { useState } from 'react';
import { ATTIVITA, attivita, chiedi, interpreta, linkSuMisura, type SuMisura as Conf } from '../../gioco/allenatore.ts';
import { useApp } from '../../lib/contesto.tsx';
import { go } from '../../lib/rotta.ts';
import { Dice } from '../../ui/Camillo.tsx';
import { Scelte, Tasto, Testata } from '../../ui/Comuni.tsx';

const ESEMPI = ['Perdo sempre pezzi nei primi minuti', 'Voglio attaccare il re arroccato', 'Finali di torre, sono scarso', 'Partita col nero contro uno da 1200'];
export default function SuMisura() {
  const { me } = useApp(); const [q, setQ] = useState(''); const [c, setC] = useState<Conf | null>(null); const [busy, setBusy] = useState(false); const elo = Math.max(400, Math.min(2000, me.ratings.tattiche.rating - 100));
  async function prepara(testo = q) {
    if (!testo.trim()) return; setBusy(true); setC(null);
    try { const r = await chiedi<Conf>('custom', { question: testo, options: ATTIVITA.map((a) => a.id) }); setC(r.available ? r : interpreta(testo, elo)); } catch { setC(interpreta(testo, elo)); }
    setBusy(false);
  }
  const partita = c && (c.start === 'partita-libera' || c.start.startsWith('apertura-'));
  return <><Testata t="Su misura" s="Dillo a parole tue: preparo l'allenamento." indietro="/gioca" />
    <form className="colonna foglio" onSubmit={(e) => { e.preventDefault(); void prepara(); }}><label className="campo"><span>Che cosa vuoi allenare?</span><input value={q} maxLength={300} onChange={(e) => setQ(e.target.value)} placeholder="Per esempio: mi inchiodano sempre i cavalli" /></label><div className="fila">{ESEMPI.map((e) => <button type="button" key={e} className="esempio" onClick={() => { setQ(e); void prepara(e); }}>{e}</button>)}</div><Tasto type="submit" icona="bacchetta" attesa={busy} disabled={!q.trim()}>Prepara</Tasto></form>
    {c && <section className="blocco colonna"><Dice umore="festa" vivo><h2>{attivita(c.start)?.n ?? 'Una partita'}</h2><p>{c.why}</p></Dice>{partita && <div className="colonna foglio"><div className="campo"><span>Forza dell'avversario: {c.force}</span><input type="range" min={400} max={2400} step={50} value={c.force} onChange={(e) => setC({ ...c, force: +e.target.value })} /></div><div className="campo"><span>Stile</span><Scelte label="Stile" value={c.style} onChange={(style) => setC({ ...c, style })} options={[{ v: 'attacco', t: 'Attacco' }, { v: 'equilibrato', t: 'Equilibrato' }, { v: 'solido', t: 'Solido' }]} /></div><div className="campo"><span>Il tuo colore</span><Scelte label="Il tuo colore" value={c.color} onChange={(color) => setC({ ...c, color })} options={[{ v: 'w', t: 'Bianco' }, { v: 'r', t: 'A caso' }, { v: 'b', t: 'Nero' }]} /></div></div>}<Tasto onClick={() => go(linkSuMisura(c))}>Inizia</Tasto></section>}</>;
}
