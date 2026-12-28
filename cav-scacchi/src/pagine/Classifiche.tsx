import { useState } from 'react';
import { useApp } from '../lib/contesto.tsx';
import { plurale } from '../lib/formato.ts';
import { rpc } from '../lib/supabase.ts';
import type { Card } from '../lib/tipi.ts';
import { Icona } from '../ui/Icona.tsx';
import { A, Avatar, Caricamento, Giocatore, Guasto, Scelte, Testata, useDati, Vuoto } from '../ui/Comuni.tsx';

type Tipo = 'settimana' | 'classi' | 'rapida' | 'lampo' | 'giorni' | 'assalto';
interface R { pos: number; player: Card; value: number; me: boolean } interface C { class: string; xp: number; players: number; mine: boolean }
const NOTE: Record<Tipo, string> = { settimana: 'Punti guadagnati da lunedì. Si riparte ogni settimana.', classi: 'Somma dei punti di ogni classe, da lunedì.', rapida: 'Punteggio nelle partite da 10 minuti in su. Entri dopo 5 partite.', lampo: 'Punteggio nelle partite veloci. Entri dopo 5 partite.', giorni: 'Punteggio nelle partite a giorni. Entri dopo 5 partite.', assalto: 'Miglior risultato in Assalto, da lunedì.' };
/** I primi tre sul podio: l'elenco sotto resta completo per chi usa un lettore di schermo. */
function podio(l: (R | C)[], k: Tipo) {
  if (l.length < 3) return null;
  return <div className="podio" aria-hidden="true">{[1, 0, 2].map((i) => { const x = l[i]; const r = 'player' in x ? x : null; const c = r ? null : (x as C); const pos = r ? r.pos : i + 1;
    return <div key={i} className={`pd pd${i + 1}`}>{i === 0 && <Icona n="corona" piena />}{r ? <Avatar piece={r.player.piece} color={r.player.color} /> : <span className="avatar av-viola pd-c">{c!.class}</span>}<b>{r ? r.player.nickname : `Classe ${c!.class}`}</b><div><span>{pos}</span><small>{r ? r.value : c!.xp}{k === 'settimana' || k === 'classi' ? ' punti' : ''}</small></div></div>; })}</div>;
}
export default function Classifiche() {
  const { me } = useApp(); const [k, setK] = useState<Tipo>('settimana'); const { data, err, reload } = useDati<{ k: Tipo; l: (R | C)[] }>(() => rpc<(R | C)[]>('leaderboard', { p_kind: k }).then((l) => ({ k, l })), [k]);
  const l = data?.k === k ? data.l : null;
  return <><Testata t="Classifiche" s={NOTE[k]} /><Scelte label="Classifica" className="linguette" value={k} onChange={setK} options={[{ v: 'settimana', t: 'Settimana' }, { v: 'classi', t: 'Classi' }, { v: 'rapida', t: 'Rapida' }, { v: 'lampo', t: 'Lampo' }, { v: 'giorni', t: 'A giorni' }, { v: 'assalto', t: 'Assalto' }]} />
    {!me.inRankings && <p className="nota">Hai scelto di non comparire nelle classifiche. <A to="/impostazioni">Cambia</A></p>}
    {err ? <Guasto testo={err} riprova={reload} /> : !l ? <Caricamento /> : !l.length ? <Vuoto azione={<A to={k === 'settimana' || k === 'classi' ? '/' : k === 'assalto' ? '/palestra/assalto' : '/gioca'} className="tasto">{k === 'settimana' || k === 'classi' ? 'Fai una lezione' : k === 'assalto' ? 'Prova Assalto' : 'Gioca una partita'}</A>}>Qui non c'è ancora nessuno. Il primo posto è libero.</Vuoto>
      : <>{podio(l, k)}<ol className="classifica">{k === 'classi' ? (l as C[]).map((c, i) => <li key={c.class} className={c.mine ? 'io' : ''}><span className={`pos p${i + 1}`}>{i + 1}</span><span className="classe"><b>{c.class}</b><small>{plurale(c.players, 'persona', 'persone')}</small></span><span className="spazio" /><b className="val">{c.xp}</b></li>) : (l as R[]).map((r) => <li key={r.player.id} className={r.me ? 'io' : ''}><span className={`pos p${r.pos}`}>{r.pos}</span><Giocatore c={r.player} sub={r.player.class ?? ' '} /><span className="spazio" /><b className="val">{r.value}</b></li>)}</ol></>}</>;
}
