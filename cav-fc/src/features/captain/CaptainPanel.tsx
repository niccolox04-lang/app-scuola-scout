import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchCallupRoster, type CallupCandidate } from '../../services/teamOpsService';
import { CallupsEditor } from '../team/CallupsEditor';
import { AnnouncementsSection } from '../team/AnnouncementsSection';
import '../staff/staff.css';
import '../team/teamops.css';

// Area capitano: rosa, convocazioni e comunicazioni alla squadra.
// Nessuna formazione, nessun dato ufficiale, nessun ruolo: il database nega queste operazioni al capitano.
export function CaptainPanel({ client, onClose }: { client: SupabaseClient; onClose: () => void }) {
  const [roster, setRoster] = useState<CallupCandidate[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchCallupRoster(client)
      .then(setRoster)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Errore'));
  }, [client]);

  return (
    <section className="sp-wrap" aria-labelledby="cp-title">
      <header className="sp-head">
        <h2 id="cp-title" className="sp-title">AREA CAPITANO</h2>
        <button type="button" className="sp-close is-close" onClick={onClose}>Chiudi</button>
      </header>

      <div className="sp-block">
        <h3 className="sp-sub">La squadra</h3>
        {error && <p role="alert" className="sp-error">{error}</p>}
        {roster === null && !error && <p className="sp-meta">Caricamento…</p>}
        {roster !== null && roster.length === 0 && <p className="sp-meta">Nessun giocatore attivo in rosa.</p>}
        {roster !== null && roster.length > 0 && (
          <ul className="ln-list">
            {roster.map((p) => (
              <li key={p.playerId} className="ln-item">
                <span>{p.number ? `${p.number} · ` : ''}{p.name}</span>
                {p.role && <span className="to-badge">{p.role}</span>}
              </li>
            ))}
          </ul>
        )}
        <p className="sp-meta">Numero di maglia e ruolo sono dati ufficiali gestiti dallo staff.</p>
      </div>

      <CallupsEditor client={client} />
      <AnnouncementsSection client={client} canPost canPostAll={false} />
    </section>
  );
}
