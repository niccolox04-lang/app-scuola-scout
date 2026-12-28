import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchUpcomingMatches, type UpcomingMatch } from '../../services/footballService';
import { formatKickoff } from '../../lib/format';

export function MatchSelect({ client, value, onChange }: { client: SupabaseClient; value: string; onChange: (v: string) => void }) {
  const [matches, setMatches] = useState<UpcomingMatch[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    fetchUpcomingMatches(client, 10)
      .then(setMatches)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Errore'));
  }, [client]);
  if (error) return <p role="alert" className="sp-error">{error}</p>;
  return (
    <select className="sp-input" value={value} onChange={(e) => onChange(e.target.value)} aria-label="Partita">
      <option value="">Scegli la partita</option>
      {matches.map((m) => (
        <option key={m.id} value={m.id}>{m.homeName} – {m.awayName} · {formatKickoff(m.kickoffAt)}</option>
      ))}
    </select>
  );
}
