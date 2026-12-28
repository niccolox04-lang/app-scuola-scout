import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAwards, type Award } from '../../services/spaceService';

const META: Record<Award['key'], { title: string; icon: string; unit: string }> = {
  top_scorer: { title: 'Capocannoniere', icon: '⚽', unit: 'gol' },
  top_assist: { title: 'Re degli assist', icon: '🎯', unit: 'assist' },
  mvp: { title: 'Migliore in campo', icon: '⭐', unit: 'voti MVP' },
  wall: { title: 'Muro del Cavour', icon: '🧤', unit: 'porte inviolate' },
};

export function AwardsPanel({ client }: { client: SupabaseClient }) {
  const [awards, setAwards] = useState<Award[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let on = true;
    fetchAwards(client).then((a) => { if (on) setAwards(a); }).catch((e: unknown) => { if (on) setError(e instanceof Error ? e.message : 'Errore'); });
    return () => { on = false; };
  }, [client]);
  if (error) return <p role="alert" className="ml-error">{error}</p>;
  if (!awards) return <div className="ml-skeleton" aria-busy="true" />;
  return (
    <section className="aw-wrap" aria-label="Premi della stagione">
      <p className="fx-note">Calcolati solo dalle partite registrate. Compaiono i giocatori con profilo pubblicato.</p>
      {awards.length === 0 && <p className="ml-empty">I premi compaiono dopo le prime partite registrate.</p>}
      <ul className="aw-grid">
        {awards.map((a) => (
          <li key={a.key} className="aw-card">
            <span className="aw-icon" aria-hidden="true">{META[a.key].icon}</span>
            <small>{META[a.key].title}</small>
            <strong>{a.name}</strong>
            <b>{a.value} {META[a.key].unit}</b>
          </li>
        ))}
      </ul>
    </section>
  );
}
