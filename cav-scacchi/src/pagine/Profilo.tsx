import { useState } from 'react';
import { TRAGUARDI } from '../contenuti/traguardi.ts';
import { useApp } from '../lib/contesto.tsx';
import { installa, installata, suApple, useInvito } from '../lib/installa.ts';
import { CATEGORIE } from '../lib/formato.ts';
import type { Category, Rating } from '../lib/tipi.ts';
import { A, Avatar, Tasto } from '../ui/Comuni.tsx';
import { Icona } from '../ui/Icona.tsx';
import { Veduta } from '../ui/Paesaggio.tsx';
import { Missioni, Settimana } from './allena/Cammino.tsx';

export const Punteggi = ({ r }: { r: Partial<Record<Category, Rating>> }) => <div className="punteggi">{(['rapida', 'lampo', 'giorni', 'tattiche'] as Category[]).map((k) => { const x = r[k]; return x && <div key={k}><span>{CATEGORIE[k]}</span><b>{x.games ? x.rating : '–'}</b><small>{!x.games ? 'mai giocato' : k === 'tattiche' ? `${x.wins} su ${x.games} risolte` : `${x.wins} V, ${x.draws} P, ${x.losses} S`}</small></div>; })}</div>;
export const Traguardi = ({ have }: { have: string[] }) => <ul className="traguardi">{Object.entries(TRAGUARDI).map(([k, t]) => <li key={k} className={have.includes(k) ? 'preso' : ''}><span><Icona n={have.includes(k) ? t.i : 'lucchetto'} /></span><b>{t.n}</b><small>{t.d}</small>{!have.includes(k) && <span className="sr">Da ottenere</span>}</li>)}</ul>;
/** Aggiunge l'app alla schermata Home: pulsante su Android e computer, istruzioni su iPhone. */
function Installa() {
  const invito = useInvito(); const [come, setCome] = useState(false);
  if (installata() || (!invito && !suApple())) return null;
  return <section className="foglio installa"><Icona n="telefono" /><div><h2>Tienila sul telefono</h2><p>Un'icona nella schermata Home, a tutto schermo come le altre app.</p>{come && <p role="status">Tocca <b>Condividi</b> nella barra di Safari, poi <b>Aggiungi alla schermata Home</b>.</p>}</div>{!come && <Tasto onClick={() => (invito ? void installa() : setCome(true))}>{invito ? 'Aggiungi' : 'Come si fa'}</Tasto>}</section>;
}
export default function Profilo() {
  const { me, signOut } = useApp();
  return <><div className={`testa-p banda l${me.startWorld}`}><Veduta n={me.startWorld} /><Avatar piece={me.piece} color={me.color} /><div><h1>{me.nickname}</h1><p>{me.staff ? 'Personale' : `${me.year}${me.section}`}, {me.xp} punti in tutto</p></div><A to="/impostazioni" className="tondo" aria-label="Impostazioni"><Icona n="ruota" /></A></div>
    <Punteggi r={me.ratings} /><Installa />
    <div className="due-col"><Settimana /><Missioni /></div>
    <section className="blocco"><Testatina n={me.badges.length} /><Traguardi have={me.badges} /></section>
    <div className="fila centro"><A to="/gioca/storico" className="tasto t-chiaro">Le tue partite</A>{me.admin && <A to="/admin" className="tasto t-chiaro">Amministrazione</A>}<button type="button" className="tasto t-testo" onClick={signOut}><Icona n="esci" />Esci</button></div></>;
}
const Testatina = ({ n }: { n: number }) => <h2>Traguardi <small>{n} su {Object.keys(TRAGUARDI).length}</small></h2>;
