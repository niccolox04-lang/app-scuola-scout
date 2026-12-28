import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchSeasonStats, type SeasonStats } from '../../services/statsService';
import './stats.css';

export function SeasonStatsSection({ client }: { client: SupabaseClient }) {
  const [stats, setStats] = useState<SeasonStats | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchSeasonStats(client)
      .then((s) => { if (active) setStats(s); })
      .catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : 'Errore'); });
    return () => { active = false; };
  }, [client]);

  if (error) return <p role="alert" className="ml-error">{error}</p>;
  if (!stats) return <div className="ml-skeleton" aria-busy="true" aria-label="Caricamento statistiche" />;
  const { team, players } = stats;
  if (team.played === 0) return <p className="ml-empty">Le statistiche compariranno dopo la prima partita terminata.</p>;

  const tiles: Array<[string, number]> = [
    ['Giocate', team.played], ['Vinte', team.won], ['Pari', team.drawn],
    ['Perse', team.lost], ['Gol fatti', team.goalsFor], ['Gol subiti', team.goalsAgainst],
  ];

  return (
    <div className="st-wrap">
      <dl className="st-tiles">
        {tiles.map(([label, value]) => (
          <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
        ))}
      </dl>
      {players.length === 0 ? (
        <p className="ml-empty">Le statistiche individuali riguardano solo chi ha pubblicato il profilo.</p>
      ) : (
        <div className="st-scroll">
          <table className="st-table">
            <caption>Solo giocatori con profilo pubblicato</caption>
            <thead>
              <tr>
                <th scope="col">Giocatore</th>
                <th scope="col"><abbr title="Presenze">Pres.</abbr></th>
                <th scope="col">Gol</th>
                <th scope="col"><abbr title="Ammonizioni">Amm.</abbr></th>
                <th scope="col"><abbr title="Espulsioni">Esp.</abbr></th>
              </tr>
            </thead>
            <tbody>
              {players.map((p) => (
                <tr key={p.playerId}>
                  <th scope="row">{p.number !== null && <span className="st-num">{p.number}</span>}{p.name}</th>
                  <td>{p.appearances}</td><td className="st-goals">{p.goals}</td><td>{p.yellow}</td><td>{p.red}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
