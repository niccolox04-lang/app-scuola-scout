import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  DELETION_WORD, executeAccountDeletion, fetchDeletionRequests, type DeletionRequest,
} from '../../services/accountService';
import { formatKickoff } from '../../lib/format';
import './admin.css';
import '../team/teamops.css';

export function DeletionsSection({ client }: { client: SupabaseClient }) {
  const [items, setItems] = useState<DeletionRequest[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [words, setWords] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let active = true;
    fetchDeletionRequests(client)
      .then((r) => { if (active) { setItems(r); setError(null); } })
      .catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : 'Errore'); });
    return () => { active = false; };
  }, [client, tick]);

  async function execute(r: DeletionRequest) {
    setBusy(r.id);
    setMsg(null);
    try {
      await executeAccountDeletion(client, r, (words[r.id] ?? '').trim());
      setMsg({ ok: true, text: `Account di ${r.nickname} eliminato.` });
      setTick((n) => n + 1);
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Eliminazione non riuscita' });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="ad-wrap">
      <p className="ad-note">
        L’eliminazione è irreversibile: cancella i dati personali e anonimizza l’account. Verifica che la richiesta sia autentica.
        Registri di punti, sicurezza e consensi restano senza nome; i tempi di conservazione sono da definire con il titolare.
      </p>
      {error && <p role="alert" className="ad-error">{error}</p>}
      {items === null && !error && <p className="ad-note">Caricamento…</p>}
      {items !== null && items.length === 0 && <p className="ad-note">Nessuna richiesta di eliminazione.</p>}
      {items !== null && items.length > 0 && (
        <ul className="to-list">
          {items.map((r) => (
            <li key={r.id} className="to-item">
              <div className="to-item-head">
                <strong>{r.nickname}</strong>
                <span className="ad-meta">{r.classLabel ?? 'classe —'} · {formatKickoff(r.requestedAt)}</span>
              </div>
              <p className="ad-note">Fotografie da rimuovere: {r.photoPaths.length}</p>
              <input className="ad-input" aria-label={`Scrivi ${DELETION_WORD} per ${r.nickname}`}
                placeholder={`Scrivi ${DELETION_WORD}`} value={words[r.id] ?? ''}
                onChange={(e) => setWords({ ...words, [r.id]: e.target.value })} />
              <div className="ad-actions">
                <button type="button" className="ad-btn ad-btn--danger"
                  disabled={busy !== null || (words[r.id] ?? '').trim() !== DELETION_WORD}
                  onClick={() => execute(r)}>Elimina definitivamente</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {msg && <p role={msg.ok ? 'status' : 'alert'} className={msg.ok ? 'ad-ok' : 'ad-error'}>{msg.text}</p>}
    </div>
  );
}
