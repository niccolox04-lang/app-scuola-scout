import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  adminDecideRoleRequest, adminListRoleRequests, type AdminRoleRequest, type RequestStatus,
} from '../../services/roleService';
import { setUserRole } from '../../services/adminService';
import { formatKickoff } from '../../lib/format';
import './admin.css';
import '../team/teamops.css';

type Tab = Extract<RequestStatus, 'pending' | 'approved' | 'rejected' | 'revoked'>;
const TABS: Array<{ key: Tab; label: string }> = [
  { key: 'pending', label: 'In attesa' },
  { key: 'approved', label: 'Approvate' },
  { key: 'rejected', label: 'Rifiutate' },
  { key: 'revoked', label: 'Revocate' },
];
const ROLE_LABEL: Record<string, string> = { captain: 'Capitano', coach: 'Coach' };

// Console admin: approvazione, rifiuto (motivazione obbligatoria) e revoca dei ruoli richiesti.
export function RoleRequestsSection({ client }: { client: SupabaseClient }) {
  const [tab, setTab] = useState<Tab>('pending');
  const [items, setItems] = useState<AdminRoleRequest[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    setItems(null);
    setError(null);
    adminListRoleRequests(client, tab)
      .then((r) => { if (active) setItems(r); })
      .catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : 'Errore'); });
    return () => { active = false; };
  }, [client, tab, tick]);

  async function decide(r: AdminRoleRequest, approve: boolean) {
    const note = (notes[r.id] ?? '').trim();
    setMsg(null);
    if (note.length < 3) { setMsg({ ok: false, text: 'Scrivi una motivazione di almeno 3 caratteri.' }); return; }
    setBusy(r.id);
    try {
      await adminDecideRoleRequest(client, r.id, approve, note);
      setMsg({ ok: true, text: approve ? 'Richiesta approvata: il ruolo è attivo.' : 'Richiesta rifiutata.' });
      setNotes((n) => { const next = { ...n }; delete next[r.id]; return next; });
      setTick((n) => n + 1);
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Decisione non riuscita' });
    } finally {
      setBusy(null);
    }
  }

  async function revoke(r: AdminRoleRequest) {
    if (!window.confirm(`Revocare il ruolo di ${ROLE_LABEL[r.role] ?? r.role} a ${r.nickname ?? 'questo utente'}?`)) return;
    setBusy(r.id);
    setMsg(null);
    try {
      await setUserRole(client, r.userId, r.role, false);
      setMsg({ ok: true, text: 'Ruolo revocato.' });
      setTick((n) => n + 1);
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Revoca non riuscita' });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="ad-wrap">
      <div className="ad-tabs" role="group" aria-label="Stato delle richieste di ruolo">
        {TABS.map((t) => (
          <button key={t.key} type="button" className="ad-tab" aria-pressed={tab === t.key} onClick={() => setTab(t.key)}>
            {t.label}
          </button>
        ))}
      </div>
      <p className="ad-note">
        Vedi nickname, classe e motivazione, mai l’email. Il capitano richiede un giocatore già collegato a un record sportivo.
      </p>
      {error && <p role="alert" className="ad-error">{error}</p>}
      {items === null && !error && <p className="ad-note">Caricamento…</p>}
      {items !== null && items.length === 0 && <p className="ad-note">Nessuna richiesta in questa sezione.</p>}

      {items !== null && items.length > 0 && (
        <ul className="to-list">
          {items.map((r) => (
            <li key={r.id} className="to-item">
              <div className="to-item-head">
                <strong>{r.nickname ?? 'senza nickname'} · {ROLE_LABEL[r.role] ?? r.role}</strong>
                <span className="ad-meta">{r.classLabel ?? 'classe —'} · {formatKickoff(r.requestedAt)}</span>
              </div>
              <span className={r.isPlayer ? 'to-badge to-badge--ok' : 'to-badge'}>
                {r.isPlayer ? 'Giocatore collegato' : 'Nessun giocatore collegato'}
              </span>
              <p className="to-text">{r.motivation}</p>
              {r.decisionNote && <p className="ad-note">Motivazione della decisione: {r.decisionNote}</p>}

              {tab === 'pending' && (
                <>
                  {r.role === 'captain' && !r.isPlayer && (
                    <p className="ad-note">Non approvabile finché l’utente non è collegato a un record sportivo.</p>
                  )}
                  <input className="ad-input" aria-label="Motivazione della decisione" placeholder="Motivazione (obbligatoria)"
                    value={notes[r.id] ?? ''} onChange={(e) => setNotes({ ...notes, [r.id]: e.target.value })} />
                  <div className="ad-actions">
                    <button type="button" className="ad-btn is-success" disabled={busy === r.id || (r.role === 'captain' && !r.isPlayer)}
                      onClick={() => decide(r, true)}>Approva</button>
                    <button type="button" className="ad-btn ad-btn--danger" disabled={busy === r.id}
                      onClick={() => decide(r, false)}>Rifiuta</button>
                  </div>
                </>
              )}
              {tab === 'approved' && (
                <div className="ad-actions">
                  <button type="button" className="ad-btn ad-btn--danger" disabled={busy === r.id}
                    onClick={() => revoke(r)}>Revoca ruolo</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {msg && <p role={msg.ok ? 'status' : 'alert'} className={msg.ok ? 'ad-ok' : 'ad-error'}>{msg.text}</p>}
    </div>
  );
}
