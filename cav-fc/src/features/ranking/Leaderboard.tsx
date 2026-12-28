import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchLeaderboard, type LeaderRow } from '../../services/gameService';
import './ranking.css';

export function Leaderboard({ client, myNickname }: { client: SupabaseClient; myNickname: string | null }) {
  const [rows, setRows] = useState<LeaderRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchLeaderboard(client, 50).then(setRows).catch((e: unknown) => setError(e instanceof Error ? e.message : 'Errore'));
  }, [client]);

  return (
    <section className="rk-wrap" aria-labelledby="rk-title">
      <h1 id="rk-title" className="rk-title">CLASSIFICA</h1>
      <p className="rk-note">Generale, basata sui punti verificati. Mostra solo i nickname.</p>
      {error && <p role="alert" className="ml-error">{error}</p>}
      {!error && rows === null && <div className="ml-skeleton" aria-busy="true" aria-label="Caricamento classifica" />}
      {rows !== null && rows.length === 0 && <p className="ml-empty">Nessun punto assegnato ancora.</p>}
      {rows !== null && rows.length > 0 && (
        <ol className="rk-list">
          {rows.map((r) => (
            <li key={`${r.pos}-${r.nickname}`} className={r.nickname === myNickname ? 'rk-row rk-row--me' : 'rk-row'}>
              <span className="rk-pos">{r.pos}</span>
              <span className="rk-nick">{r.nickname}</span>
              <span className="rk-class">{r.classLabel}</span>
              <span className="rk-points">{r.points}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
