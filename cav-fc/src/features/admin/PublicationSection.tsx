import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { listPublication, setPublicationAllowed, type PublicationRow } from '../../services/adminService';
import './admin.css';
import '../team/teamops.css';

// Autorizzazione alla pubblicazione dei profili (decisione D-025): senza questo consenso dell'amministratore
// nessun profilo può essere pubblicato. Revocarlo nasconde subito il profilo già pubblicato.
export function PublicationSection({ client }: { client: SupabaseClient }) {
  const [rows, setRows] = useState<PublicationRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    listPublication(client)
      .then((r) => { if (active) { setRows(r); setError(null); } })
      .catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : 'Errore'); });
    return () => { active = false; };
  }, [client, tick]);

  async function toggle(row: PublicationRow) {
    const note = (notes[row.playerId] ?? '').trim();
    setMsg(null);
    if (note.length < 3) { setMsg({ ok: false, text: 'Indica la motivazione (almeno 3 caratteri).' }); return; }
    if (row.publicationAllowed && !window.confirm(`Revocare l’autorizzazione a ${row.name}? Il profilo verrà nascosto subito.`)) return;
    setBusy(row.playerId);
    try {
      await setPublicationAllowed(client, row.playerId, !row.publicationAllowed, note);
      setMsg({ ok: true, text: row.publicationAllowed ? 'Autorizzazione revocata.' : 'Pubblicazione autorizzata.' });
      setNotes((n) => { const next = { ...n }; delete next[row.playerId]; return next; });
      setTick((n) => n + 1);
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Operazione non riuscita' });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="ad-wrap">
      <p className="ad-note">
        L’autorizzazione è la condizione perché un giocatore possa pubblicare il proprio profilo. Per i minorenni
        concedila solo dopo la verifica del consenso con la scuola e i genitori. Ogni modifica è registrata.
      </p>
      {error && <p role="alert" className="ad-error">{error}</p>}
      {rows === null && !error && <p className="ad-note">Caricamento…</p>}
      {rows !== null && rows.length === 0 && <p className="ad-note">Nessun giocatore attivo.</p>}
      {rows !== null && rows.length > 0 && (
        <ul className="to-list">
          {rows.map((r) => (
            <li key={r.playerId} className="to-item">
              <div className="to-item-head">
                <strong>{r.number ? `${r.number} · ` : ''}{r.name}</strong>
                <span>
                  <span className={r.publicationAllowed ? 'to-badge to-badge--ok' : 'to-badge'}>
                    {r.publicationAllowed ? 'Autorizzato' : 'Non autorizzato'}
                  </span>{' '}
                  <span className="to-badge">{r.isPublished ? 'Profilo pubblico' : 'Non pubblicato'}</span>
                </span>
              </div>
              {!r.isLinked && <p className="ad-note">Nessun account collegato: la pubblicazione non è possibile finché non viene approvato il collegamento.</p>}
              <input className="ad-input" aria-label={`Motivazione per ${r.name}`} placeholder="Motivazione (obbligatoria)"
                value={notes[r.playerId] ?? ''} onChange={(e) => setNotes({ ...notes, [r.playerId]: e.target.value })} />
              <div className="ad-actions">
                <button type="button" className={r.publicationAllowed ? 'ad-btn ad-btn--danger' : 'ad-btn is-success'}
                  disabled={busy === r.playerId} onClick={() => toggle(r)}>
                  {r.publicationAllowed ? 'Revoca autorizzazione' : 'Autorizza pubblicazione'}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {msg && <p role={msg.ok ? 'status' : 'alert'} className={msg.ok ? 'ad-ok' : 'ad-error'}>{msg.text}</p>}
    </div>
  );
}
