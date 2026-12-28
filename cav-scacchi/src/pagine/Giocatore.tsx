import { useState } from 'react';
import { useApp } from '../lib/contesto.tsx';
import { rpc } from '../lib/supabase.ts';
import { go } from '../lib/rotta.ts';
import type { Card, Category, Rating } from '../lib/tipi.ts';
import { Avatar, Caricamento, Guasto, Tasto, useDati } from '../ui/Comuni.tsx';
import { Icona } from '../ui/Icona.tsx';
import { Veduta } from '../ui/Paesaggio.tsx';
import { Segnala } from './gioca/Online.tsx';
import { Punteggi, Traguardi } from './Profilo.tsx';

interface P { player: Card; me: boolean; xp: number; streak: number; ratings: Partial<Record<Category, Rating>>; badges: string[]; versus: { wins: number; draws: number; losses: number } }
export default function Giocatore({ nick }: { nick: string }) {
  const { me } = useApp(); const { data: p, err, reload } = useDati(() => rpc<P>('player_profile', { p_nickname: nick }), [nick]); const [rep, setRep] = useState(false);
  if (err) return <Guasto testo={err} riprova={reload} />; if (!p) return <Caricamento />;
  const v = p.versus; const n = v.wins + v.draws + v.losses;
  return <><div className="testa-p banda l3"><Veduta n={3} /><button type="button" className="tondo" aria-label="Indietro" onClick={() => history.back()}><Icona n="dietro" /></button><Avatar piece={p.player.piece} color={p.player.color} online={p.player.online} /><div><h1>{p.player.nickname}</h1><p>{[p.player.class, `${p.xp} punti`, p.streak > 1 && `${p.streak} giorni di serie`].filter(Boolean).join(', ')}</p></div></div>
    {!p.me && <div className="foglio scontri"><p>{n ? <>Tra voi: <b>{v.wins}</b> vinte da te, <b>{v.losses}</b> da {p.player.nickname}{v.draws > 0 && <>, <b>{v.draws}</b> patte</>}.</> : 'Non avete ancora giocato insieme.'}</p><Tasto icona="gioca" onClick={() => go(`/gioca?sfida=${encodeURIComponent(p.player.nickname!)}`)}>Sfida</Tasto></div>}
    <Punteggi r={p.ratings} /><section className="blocco"><h2>Traguardi</h2><Traguardi have={p.badges} /></section>
    {!p.me && me.nickname && <button type="button" className="segnala" onClick={() => setRep(true)}>Segnala {p.player.nickname}</button>}<Segnala open={rep} onClose={() => setRep(false)} nick={p.player.nickname ?? ''} /></>;
}
