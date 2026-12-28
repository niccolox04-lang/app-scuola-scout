import { nomeAvversario } from '../../gioco/bot.ts';
import { plurale, quando } from '../../lib/formato.ts';
import { rpc } from '../../lib/supabase.ts';
import type { GameRow } from '../../lib/tipi.ts';
import { A, Caricamento, Guasto, Testata, useDati, Vuoto } from '../../ui/Comuni.tsx';
import { Partitina } from './Gioca.tsx';

export default function Storico() {
  const { data, err, reload } = useDati(() => Promise.all([rpc<GameRow[]>('game_history', { p_limit: 30 }), rpc<{ games: { id: string; opponent: string; outcome: 'win' | 'loss' | 'draw'; at: string; ply: number }[] }>('solo_history')]), []);
  if (err) return <Guasto testo={err} riprova={reload} />; if (!data) return <Caricamento />; const [on, solo] = data;
  return <><Testata t="Partite finite" s="Toccane una per analizzarla." indietro="/gioca" />{!on.length && !solo.games.length && <Vuoto azione={<A to="/gioca" className="tasto">Gioca una partita</A>}>Qui troverai le tue partite, pronte da rivedere.</Vuoto>}{on.length > 0 && <section className="blocco"><h2>Online</h2><div className="partitine">{on.map((g) => <Partitina key={g.id} g={g} />)}</div></section>}{solo.games.length > 0 && <section className="blocco"><h2>Contro il computer</h2>{solo.games.map((g) => <A key={g.id} to={`/analisi/solo/${g.id}`} className="riga foglio"><span><b>{nomeAvversario(g.opponent)}</b><br /><small>{quando(g.at)}, {plurale(Math.ceil(g.ply / 2), 'mossa', 'mosse')}</small></span><span className="spazio" /><span className={`etichetta ${g.outcome}`}>{g.outcome === 'win' ? 'Vinta' : g.outcome === 'loss' ? 'Persa' : 'Patta'}</span></A>)}</section>}</>;
}
