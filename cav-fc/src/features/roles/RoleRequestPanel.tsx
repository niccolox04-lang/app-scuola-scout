import { useEffect, useState, type FormEvent } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  fetchMyRoleRequests, requestRole, withdrawRoleRequest,
  type MyRoleRequest, type RequestableRole, type RequestStatus,
} from '../../services/roleService';
import { formatKickoff } from '../../lib/format';
import '../admin/admin.css';
import '../team/teamops.css';

const ROLE_LABEL: Record<RequestableRole, string> = { captain: 'Capitano', coach: 'Coach / Allenatore' };
const STATUS_LABEL: Record<RequestStatus, string> = {
  pending: 'In attesa', approved: 'Approvata', rejected: 'Rifiutata', withdrawn: 'Ritirata', revoked: 'Revocata',
};
const MIN = 10;
const MAX = 500;

// Richiesta di riconoscimento come capitano o coach. Nessun privilegio è automatico:
// la decisione spetta a un amministratore e viene applicata dal database.
export function RoleRequestPanel({
  client, roles, onClose,
}: { client: SupabaseClient; roles: string[]; onClose: () => void }) {
  const [items, setItems] = useState<MyRoleRequest[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [role, setRole] = useState<RequestableRole>('captain');
  const [motivation, setMotivation] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    fetchMyRoleRequests(client)
      .then((r) => { if (active) { setItems(r); setError(null); } })
      .catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : 'Errore'); });
    return () => { active = false; };
  }, [client, tick]);

  const pendingRoles = (items ?? []).filter((r) => r.status === 'pending').map((r) => r.role);
  const blocked = roles.includes(role) || pendingRoles.includes(role);
  const length = motivation.trim().length;
  const canSubmit = !busy && !blocked && length >= MIN && length <= MAX;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    setMsg(null);
    try {
      await requestRole(client, role, motivation);
      setMotivation('');
      setMsg({ ok: true, text: 'Richiesta inviata. Un amministratore la valuterà: finché non è approvata non cambia nulla nei tuoi permessi.' });
      setTick((n) => n + 1);
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Invio non riuscito' });
    } finally {
      setBusy(false);
    }
  }

  async function withdraw(id: string) {
    setBusy(true);
    setMsg(null);
    try {
      await withdrawRoleRequest(client, id);
      setMsg({ ok: true, text: 'Richiesta ritirata.' });
      setTick((n) => n + 1);
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Operazione non riuscita' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="ad-wrap" aria-labelledby="rr-title">
      <header className="ad-row-main">
        <h2 id="rr-title" className="ad-sub">IL MIO RUOLO</h2>
        <span className="ad-actions">
          <button type="button" className="ad-btn" disabled={busy} onClick={() => setTick((n) => n + 1)}>Aggiorna</button>
          <button type="button" className="ad-btn is-close" onClick={onClose}>Chiudi</button>
        </span>
      </header>

      <p className="ad-note">
        Ruoli attivi: {roles.filter((r) => r !== 'member').map((r) => (r === 'captain' ? 'Capitano' : r === 'coach' ? 'Coach' : r === 'admin' ? 'Amministratore' : r)).join(', ') || 'nessuno (tifoso o giocatore)'}.
        Il capitano deve essere un giocatore già riconosciuto dallo staff; capitano e coach non si possono avere insieme.
      </p>

      <form className="ad-wrap" onSubmit={submit}>
        <h3 className="ad-sub">Richiedi un ruolo</h3>
        <select className="ad-input" aria-label="Ruolo richiesto" value={role}
          onChange={(e) => setRole(e.target.value as RequestableRole)}>
          <option value="captain">{ROLE_LABEL.captain}</option>
          <option value="coach">{ROLE_LABEL.coach}</option>
        </select>
        <textarea className="to-area" aria-label="Motivazione" maxLength={MAX}
          placeholder={`Perché chiedi questo ruolo? (almeno ${MIN} caratteri)`}
          value={motivation} onChange={(e) => setMotivation(e.target.value)} />
        <span className="to-count">{length}/{MAX}</span>
        {blocked && (
          <p className="ad-note">
            {roles.includes(role) ? 'Hai già questo ruolo.' : 'Hai già una richiesta in attesa per questo ruolo.'}
          </p>
        )}
        <button type="submit" className="ad-submit" disabled={!canSubmit}>INVIA RICHIESTA</button>
      </form>

      {msg && <p role={msg.ok ? 'status' : 'alert'} className={msg.ok ? 'ad-ok' : 'ad-error'}>{msg.text}</p>}
      {error && <p role="alert" className="ad-error">{error}</p>}

      <h3 className="ad-sub">Le mie richieste</h3>
      {items === null && !error && <p className="ad-note">Caricamento…</p>}
      {items !== null && items.length === 0 && <p className="ad-note">Nessuna richiesta inviata.</p>}
      {items !== null && items.length > 0 && (
        <ul className="to-list">
          {items.map((r) => (
            <li key={r.id} className="to-item">
              <div className="to-item-head">
                <strong>{ROLE_LABEL[r.role] ?? r.role}</strong>
                <span className={r.status === 'approved' ? 'to-badge to-badge--ok' : r.status === 'rejected' || r.status === 'revoked' ? 'to-badge to-badge--no' : 'to-badge'}>
                  {STATUS_LABEL[r.status] ?? r.status}
                </span>
              </div>
              <span className="ad-meta">Inviata il {formatKickoff(r.requestedAt)}{r.decidedAt ? ` · decisa il ${formatKickoff(r.decidedAt)}` : ''}</span>
              <p className="to-text">{r.motivation}</p>
              {r.decisionNote && (r.status === 'rejected' || r.status === 'revoked' || r.status === 'approved') && (
                <p className="ad-note">Motivazione dell’amministratore: {r.decisionNote}</p>
              )}
              {r.status === 'pending' && (
                <div className="ad-actions">
                  <button type="button" className="ad-btn ad-btn--danger" disabled={busy} onClick={() => withdraw(r.id)}>Ritira richiesta</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
