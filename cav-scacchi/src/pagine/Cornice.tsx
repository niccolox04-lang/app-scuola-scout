import { useCallback, useEffect, useState } from 'react';
import { useApp, useSignal } from '../lib/contesto.tsx';
import { rpc } from '../lib/supabase.ts';
import type { Lobby } from '../lib/tipi.ts';
import { A, Avatar } from '../ui/Comuni.tsx';
import { Icona, type NomeIcona } from '../ui/Icona.tsx';
import { Pezzo } from '../scacchiera/Scacchiera.tsx';

const VOCI: [string, string, NomeIcona][] = [['/', 'Cammino', 'cammino'], ['/palestra', 'Palestra', 'palestra'], ['/gioca', 'Gioca', 'gioca'], ['/classifiche', 'Classifiche', 'classifica'], ['/profilo', 'Profilo', 'profilo']];
/** Pagine a tutto schermo: lezioni e partite, senza menu. */
const PIENA = /^\/(lezione|partita|gioca\/solo|palestra\/(tattiche|giorno|assalto|sopravvivenza|coordinate|ripasso|(aperture|finali)\/.+))/;

export default function Cornice({ path, children }: { path: string; children: React.ReactNode }) {
  const { me } = useApp(); const [wait, setWait] = useState(0); const p = path.split('?')[0]; const full = PIENA.test(p);
  const check = useCallback(() => { rpc<Lobby>('lobby').then((l) => setWait(l.games.filter((g) => g.myTurn).length + l.incoming.length)).catch(() => {}); }, []);
  useEffect(() => { check(); const t = setInterval(() => { if (!document.hidden) check(); }, 60_000); return () => clearInterval(t); }, [check, p]);
  useSignal(check);
  useEffect(() => { document.title = wait ? `(${wait}) CAV-Scacchi` : 'CAV-Scacchi'; }, [wait]);
  const here = (to: string) => (to === '/' ? p === '/' || p === '/cammino' : p === to || p.startsWith(`${to}/`) || (to === '/profilo' && /^\/(impostazioni|admin|privacy)/.test(p)) || (to === '/gioca' && /^\/(analisi|partita)/.test(p)) || (to === '/classifiche' && p.startsWith('/giocatore')));
  if (full) return <div className="piena">{children}</div>;
  return (
    <div className="cornice">
      <a className="salta" href="#contenuto">Vai al contenuto</a>
      <nav className="menu" aria-label="Principale"><A to="/" className="marchio"><Pezzo p="wP" /><span>CAV-Scacchi</span></A>{VOCI.map(([to, t, i]) => <A key={to} to={to} className="voce" aria-current={here(to) ? 'page' : undefined}><span className="voce-i"><Icona n={i} />{to === '/gioca' && wait > 0 && <b className="conta"><span className="sr">In attesa: </span>{wait}</b>}</span><span>{t}</span></A>)}</nav>
      <header className="alto"><A to="/" className="marchio"><Pezzo p="wP" /></A><Statini /><A to="/profilo" aria-label="Il tuo profilo"><Avatar piece={me.piece} color={me.color} /></A></header>
      {me.notice && <Avviso key={me.notice} t={me.notice} />}
      <main id="contenuto" tabIndex={-1}>{children}</main>
    </div>
  );
}
/** Messaggio di chi gestisce l'app. Chiuso una volta, non torna finché non cambia. */
function Avviso({ t }: { t: string }) {
  const K = 'cav-scacchi-avviso'; const [via, setVia] = useState(() => { try { return localStorage.getItem(K) === t; } catch { return false; } });
  if (via) return null;
  return <aside className="annuncio" aria-label="Avviso"><Icona n="campana" /><p>{t}</p><button type="button" className="tondo" aria-label="Chiudi l'avviso" onClick={() => { try { localStorage.setItem(K, t); } catch { /* spazio non disponibile */ } setVia(true); }}><Icona n="chiudi" /></button></aside>;
}
export function Statini() {
  const { me } = useApp();
  return <A to="/profilo" className="statini"><span className={`st st-fiamma ${me.streakToday ? 'accesa' : ''}`} title={me.streakToday ? 'Serie salva per oggi' : 'Guadagna punti oggi per non perdere la serie'}><Icona n="fiamma" piena={me.streakToday} /><b>{me.streak}</b><span className="sr">giorni di serie</span></span><span className="st st-punti" title="Punti di oggi"><Icona n="lampo" piena /><b>{me.today.xp}</b><small>/{me.goal}</small><span className="sr">punti oggi</span></span></A>;
}
