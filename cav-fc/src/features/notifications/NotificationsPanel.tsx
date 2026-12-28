import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchNotifications, markNotificationsRead, type AppNotification } from '../../services/notificationService';
import { formatKickoff } from '../../lib/format';
import { KIND_LABEL } from './labels';
import './notifications.css';

export function NotificationsPanel({
  client, onClose, onSettings,
}: { client: SupabaseClient; onClose: () => void; onSettings: () => void }) {
  const [items, setItems] = useState<AppNotification[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let active = true;
    fetchNotifications(client)
      .then((r) => { if (active) { setItems(r); setError(null); } })
      .catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : 'Errore'); });
    return () => { active = false; };
  }, [client, tick]);

  async function read(ids: string[] | null) {
    setBusy(true);
    try {
      await markNotificationsRead(client, ids);
      setTick((n) => n + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Operazione non riuscita');
    } finally {
      setBusy(false);
    }
  }

  const unread = items?.filter((n) => !n.isRead).length ?? 0;

  return (
    <section className="sp-wrap" aria-labelledby="nt-title">
      <header className="sp-head">
        <h2 id="nt-title" className="sp-title">NOTIFICHE</h2>
        <button type="button" className="sp-close is-close" onClick={onClose}>Chiudi</button>
      </header>
      <div className="nt-tools">
        <button type="button" className="sp-close" disabled={busy || unread === 0} onClick={() => read(null)}>
          Segna tutte come lette
        </button>
        <button type="button" className="sp-close" onClick={onSettings}>Preferenze</button>
      </div>
      {error && <p role="alert" className="sp-error">{error}</p>}
      {items === null && !error && <div className="ml-skeleton" aria-busy="true" aria-label="Caricamento notifiche" />}
      {items !== null && items.length === 0 && (
        <p className="ml-empty">Nessuna notifica. Qui arriveranno comunicazioni, convocazioni e decisioni che ti riguardano.</p>
      )}
      {items !== null && items.length > 0 && (
        <ul className="nt-list">
          {items.map((n) => (
            <li key={n.id} className={n.isRead ? 'nt-item' : 'nt-item nt-item--new'}>
              <p className="nt-meta">{KIND_LABEL[n.kind] ?? 'Avviso'} · {formatKickoff(n.createdAt)}{!n.isRead && ' · nuova'}</p>
              <h3 className="nt-title">{n.title}</h3>
              {n.body && <p className="nt-body">{n.body}</p>}
              {!n.isRead && (
                <button type="button" className="nt-read" disabled={busy} onClick={() => read([n.id])}>Segna come letta</button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
