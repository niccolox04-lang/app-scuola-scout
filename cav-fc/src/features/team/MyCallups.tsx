import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchMyCallups, respondCallup, type CallupStatus, type MyCallup } from '../../services/teamOpsService';
import { formatKickoff } from '../../lib/format';
import '../admin/admin.css';
import './teamops.css';

const STATUS_LABEL: Record<CallupStatus, string> = { called: 'Da confermare', confirmed: 'Presenza confermata', declined: 'Non disponibile' };

// Le mie convocazioni. Per chi non è un giocatore collegato l'elenco è vuoto e la sezione non compare.
export function MyCallups({ client }: { client: SupabaseClient }) {
  const [items, setItems] = useState<MyCallup[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchMyCallups(client)
      .then((r) => { if (active) { setItems(r); setError(null); } })
      .catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : 'Errore'); });
    return () => { active = false; };
  }, [client, tick]);

  async function answer(matchId: string, accept: boolean) {
    setBusy(matchId);
    setError(null);
    try {
      await respondCallup(client, matchId, accept);
      setTick((n) => n + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Risposta non registrata');
    } finally {
      setBusy(null);
    }
  }

  if (items === null || (items.length === 0 && !error)) return null;

  return (
    <div className="ad-wrap">
      <h3 className="ad-sub">Le mie convocazioni</h3>
      {error && <p role="alert" className="ad-error">{error}</p>}
      <ul className="to-list">
        {items.map((c) => (
          <li key={c.matchId} className="to-item">
            <div className="to-item-head">
              <strong>{c.homeName} – {c.awayName}</strong>
              <span className={c.status === 'confirmed' ? 'to-badge to-badge--ok' : c.status === 'declined' ? 'to-badge to-badge--no' : 'to-badge'}>
                {STATUS_LABEL[c.status]}
              </span>
            </div>
            <span className="ad-meta">{formatKickoff(c.kickoffAt)}{c.venue ? ` · ${c.venue}` : ''}{c.competition ? ` · ${c.competition}` : ''}</span>
            <div className="ad-actions">
              <button type="button" className="ad-btn is-success" disabled={busy === c.matchId || c.status === 'confirmed'}
                onClick={() => answer(c.matchId, true)}>Ci sono</button>
              <button type="button" className="ad-btn ad-btn--danger" disabled={busy === c.matchId || c.status === 'declined'}
                onClick={() => answer(c.matchId, false)}>Non posso</button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
