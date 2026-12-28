import { useState } from 'react';
import { tema } from '../../contenuti/temi.ts';
import { ATTIVITA, attivita, chiedi, pianoBase } from '../../gioco/allenatore.ts';
import { useApp } from '../../lib/contesto.tsx';
import { rpc } from '../../lib/supabase.ts';
import { A, Caricamento, Guasto, Tasto, Testata, useDati, Vuoto } from '../../ui/Comuni.tsx';
import type { Stats } from './Palestra.tsx';

type Giorno = { id: string; why: string }; const KEY = 'cav-scacchi-piano';
export default function Piano() {
  const { me } = useApp(); const { data, err, reload } = useDati(() => rpc<Stats>('puzzle_stats'), []); const [busy, setBusy] = useState(false); const [nota, setNota] = useState<string | null>(null);
  const [plan, setPlan] = useState<{ at: string; days: Giorno[] } | null>(() => { try { const p = JSON.parse(localStorage.getItem(`${KEY}-${me.id}`) ?? 'null'); return p?.days?.every((d: Giorno) => attivita(d.id)) ? p : null; } catch { return null; } });
  if (err) return <Guasto testo={err} riprova={reload} />; if (!data) return <Caricamento />;
  const rows = Object.entries(data.themes).filter(([k, v]) => v.n >= 3 && tema(k)).map(([k, v]) => ({ k, n: v.n, pct: Math.round((v.ok / v.n) * 100) })).sort((a, b) => a.pct - b.pct); const weak = rows.filter((r) => r.pct < 75);
  async function make() {
    setBusy(true); setNota(null); let days = pianoBase(weak.map((r) => r.k));
    try { const r = await chiedi<{ days: Giorno[] }>('plan', { stats: [`punteggio tattiche ${me.ratings.tattiche.rating}`, `punteggio rapida ${me.ratings.rapida.rating}`, ...rows.slice(0, 20).map((x) => `${x.k}: ${x.pct}% giuste su ${x.n}`)], options: ATTIVITA.map((a) => a.id).slice(0, 50) }); if (r.available) days = r.days; else setNota('Piano preparato senza IA, dai tuoi risultati.'); } catch (e) { setNota(`${(e as Error).message} Intanto ecco un piano preparato dai tuoi risultati.`); }
    const p = { at: new Date().toISOString(), days }; setPlan(p); try { localStorage.setItem(`${KEY}-${me.id}`, JSON.stringify(p)); } catch { /* spazio non disponibile */ } setBusy(false);
  }
  const today = plan ? Math.floor((Date.now() - new Date(plan.at).setHours(0, 0, 0, 0)) / 864e5) : -1;
  return <><Testata t="Punti deboli e piano" indietro="/palestra" />
    <section className="blocco foglio"><h2>Quanto ne risolvi, tema per tema</h2>{rows.length ? <ul className="deboli">{rows.map((r) => <li key={r.k}><A to={`/palestra/tattiche?tema=${r.k}`}>{tema(r.k)!.n}</A><span className="deb-b" aria-hidden="true"><i className={r.pct < 60 ? 'no' : ''} style={{ width: `${r.pct}%` }} /></span><b>{r.pct}%</b><small>{r.n} fatte</small></li>)}</ul> : <Vuoto azione={<A to="/palestra/tattiche" className="tasto">Fai le prime tattiche</A>}>Servono almeno 3 tattiche dello stesso tema per capire dove sbagli.</Vuoto>}</section>
    <section className="blocco foglio"><h2>Il tuo piano di 7 giorni</h2>{nota && <p className="nota" role="status">{nota}</p>}{plan ? <ol className="piano">{plan.days.map((d, i) => <li key={i} className={i === today ? 'oggi' : ''}><span>{i === today ? 'Oggi' : `Giorno ${i + 1}`}</span><div><A to={attivita(d.id)!.to}>{attivita(d.id)!.n}</A><p>{d.why}</p></div></li>)}</ol> : <p>Un'attività al giorno, circa 15 minuti, scelta in base a dove sbagli.</p>}<Tasto icona="bacchetta" attesa={busy} tono={plan ? 'chiaro' : 'indaco'} onClick={make}>{plan ? 'Prepara un piano nuovo' : 'Prepara il mio piano'}</Tasto></section></>;
}
