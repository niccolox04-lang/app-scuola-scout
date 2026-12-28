import { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '../../lib/contesto.tsx';
import { durata, orologio, tempo } from '../../lib/formato.ts';
import { go } from '../../lib/rotta.ts';
import { rpc } from '../../lib/supabase.ts';
import type { Card } from '../../lib/tipi.ts';
import { Caricamento, Coriandoli, Giocatore, Guasto, Tasto, Testata } from '../../ui/Comuni.tsx';
import { Icona } from '../../ui/Icona.tsx';

interface T { id: string; name: string; tc: string; startsInMs: number; endsInMs: number; joined: boolean; players: { player: Card; me: boolean; score: number; games: number; wins: number; fire: boolean }[] }
export default function Torneo({ id }: { id: string }) {
  const { fail } = useApp(); const [t, setT] = useState<T | null>(null); const [err, setErr] = useState<string | null>(null); const [cerca, setCerca] = useState(false); const at = useRef(0); const [, tick] = useState(0); const on = useRef(false);
  const load = useCallback(() => rpc<T>('tournament_state', { p_id: id }).then((x) => { at.current = performance.now(); setT(x); setErr(null); }).catch((e) => setErr(e.message)), [id]);
  useEffect(() => { void load(); const a = setInterval(() => { if (!document.hidden) void load(); }, 8000), b = setInterval(() => tick((x) => x + 1), 1000); return () => { clearInterval(a); clearInterval(b); if (on.current) { on.current = false; void rpc('cancel_search').catch(() => {}); } }; }, [load]);
  useEffect(() => { on.current = cerca; if (!cerca || !t) return; const ping = () => rpc<{ game?: string; closed?: boolean }>('find_opponent', { p_tc: t.tc, p_variant: 'classica', p_rated: true, p_tournament: id }).then((r) => { if (r.closed) { setCerca(false); void load(); } if (r.game && on.current) { on.current = false; go(`/partita/${r.game}`); } }).catch((e) => { setCerca(false); fail(e); }); void ping(); const k = setInterval(ping, 3000); return () => clearInterval(k); }, [cerca]);
  if (err && !t) return <Guasto testo={err} riprova={load} />; if (!t) return <Caricamento />;
  const p = performance.now() - at.current; const via = t.startsInMs - p, fine = t.endsInMs - p; const live = via <= 0 && fine > 0; const over = fine <= 0;
  return <><Testata t={t.name} s={`${tempo(t.tc)}. ${over ? 'Finito' : live ? `Finisce tra ${orologio(fine)}` : `Comincia tra ${durata(via)}`}`} indietro="/gioca">{!over && (t.joined ? live ? <Tasto tono={cerca ? 'chiaro' : 'menta'} attesa={cerca} disabled={false} onClick={() => setCerca(true)}>{cerca ? 'Cerco avversario…' : 'Gioca adesso'}</Tasto> : <Tasto tono="chiaro" onClick={() => rpc('join_tournament', { p_id: id, p_join: false }).then(load).catch(fail)}>Ritirati</Tasto> : <Tasto onClick={() => rpc('join_tournament', { p_id: id, p_join: true }).then(load).catch(fail)}>Iscriviti</Tasto>)}</Testata>
    {cerca && <p className="nota" role="status">Tieni aperta la pagina. <button type="button" className="tasto t-testo" onClick={() => { setCerca(false); void rpc('cancel_search'); }}>Mi fermo</button></p>}{over && t.players[0]?.me && t.players[0].score > 0 && <Coriandoli />}
    <ol className="classifica">{t.players.map((x, i) => <li key={x.player.id} className={x.me ? 'io' : ''}><span className={`pos p${i + 1}`}>{i + 1}</span><Giocatore c={x.player} sub={`${x.games} partite, ${x.wins} vinte`} /><span className="spazio" />{x.fire && live && <span className="etichetta viva" title="Serie di vittorie: punti doppi"><Icona n="fiamma" piena /></span>}<b className="val">{x.score}</b></li>)}</ol></>;
}
