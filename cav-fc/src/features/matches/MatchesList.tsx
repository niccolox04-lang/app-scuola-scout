import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchUpcomingMatches, type UpcomingMatch } from '../../services/footballService';
import { fetchFinishedMatches } from '../../services/matchService';
import { MatchCard } from '../football/MatchCard';
import './matches.css';

type Tab = 'upcoming' | 'archive';

export function MatchesList({ client, onOpen }: { client: SupabaseClient; onOpen: (id: string) => void }) {
  const [tab, setTab] = useState<Tab>('upcoming');
  const [items, setItems] = useState<UpcomingMatch[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setItems(null);
    setError(null);
    const load = tab === 'upcoming'
      ? fetchUpcomingMatches(client, 20)
      : fetchFinishedMatches(client, 30);
    load
      .then((rows) => { if (active) setItems(rows); })
      .catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : 'Errore'); });
    return () => { active = false; };
  }, [client, tab]);

  return (
    <section className="ml-wrap" aria-labelledby="ml-title">
      <h1 id="ml-title" className="ml-title">PARTITE</h1>
      <div className="ml-tabs" role="group" aria-label="Filtra partite">
        <button type="button" className="ml-tab" aria-pressed={tab === 'upcoming'} onClick={() => setTab('upcoming')}>In programma</button>
        <button type="button" className="ml-tab" aria-pressed={tab === 'archive'} onClick={() => setTab('archive')}>Archivio</button>
      </div>

      {error && <p role="alert" className="ml-error">{error}</p>}
      {!error && items === null && <div className="ml-skeleton" aria-busy="true" aria-label="Caricamento partite" />}
      {items !== null && items.length === 0 && (
        <p className="ml-empty">{tab === 'upcoming' ? 'Nessuna partita in programma.' : 'Nessuna partita archiviata.'}</p>
      )}
      {items !== null && items.length > 0 && (
        <div className="ml-list">
          {items.map((m) => <MatchCard key={m.id} match={m} onOpen={() => onOpen(m.id)} />)}
        </div>
      )}
    </section>
  );
}
