import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchRoster, type Player } from '../../services/teamService';
import { PlayerCard } from '../player/PlayerCard';
import { PlayerPhoto } from '../player/PlayerPhoto';
import { SeasonStatsSection } from './SeasonStatsSection';
import './team.css';

// Rosa pubblica: solo i giocatori che hanno scelto di pubblicare il proprio profilo.
export function Roster({ client }: { client: SupabaseClient }) {
  const [players, setPlayers] = useState<Player[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [tab, setTab] = useState<'roster' | 'stats'>('roster');

  useEffect(() => {
    fetchRoster(client).then(setPlayers).catch((e: unknown) => setError(e instanceof Error ? e.message : 'Errore'));
  }, [client]);

  return (
    <section className="tm-wrap" aria-labelledby="tm-title">
      <h1 id="tm-title" className="tm-title">LA SQUADRA</h1>
      <div className="ml-tabs" role="group" aria-label="Sezioni della squadra">
        <button type="button" className="ml-tab" aria-pressed={tab === 'roster'} onClick={() => setTab('roster')}>Rosa</button>
        <button type="button" className="ml-tab" aria-pressed={tab === 'stats'} onClick={() => setTab('stats')}>Statistiche</button>
      </div>
      {tab === 'stats' && <SeasonStatsSection client={client} />}
      {tab === 'roster' && (<>
      {error && <p role="alert" className="ml-error">{error}</p>}
      {!error && players === null && <div className="ml-skeleton" aria-busy="true" aria-label="Caricamento rosa" />}
      {players !== null && players.length === 0 && (
        <p className="ml-empty">I giocatori compariranno qui quando avranno scelto di pubblicare il proprio profilo.</p>
      )}
      {players !== null && players.length > 0 && (
        <ul className="tm-grid">
          {players.map((p) => {
            const open = openId === p.id;
            return (
              <li key={p.id}>
                <button type="button" className="tm-toggle" aria-expanded={open}
                  onClick={() => setOpenId(open ? null : p.id)}>
                  <PlayerPhoto client={client} path={p.photoPath} alt={`Fotografia di ${p.name}`} />
                  <PlayerCard detailed={open} data={{
                    name: p.name, number: p.number, role: p.role, secondaryRole: p.secondaryRole,
                    heightCm: p.heightCm, preferredFoot: p.preferredFoot, traits: p.traits, bio: p.bio,
                  }} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      </>)}
    </section>
  );
}
