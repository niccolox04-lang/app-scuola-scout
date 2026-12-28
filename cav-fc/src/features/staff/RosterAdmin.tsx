import { useEffect, useState, type FormEvent } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createPlayer, fetchRosterAll, updatePlayer, type PlayerAdmin } from '../../services/teamService';
import { PLAYER_ROLES, validatePlayerForm } from './playerForm';
import { ROLE_LABEL } from '../team/roles';

interface Draft { name: string; number: string; role: string; bio: string; isActive: boolean }

const emptyDraft: Draft = { name: '', number: '', role: '', bio: '', isActive: true };

function PlayerFields({ value, onChange, disabled }: {
  value: Draft; onChange: (d: Draft) => void; disabled: boolean;
}) {
  return (
    <>
      <input className="sp-input" value={value.name} maxLength={40} disabled={disabled}
        aria-label="Nome pubblico" placeholder="Nome pubblico"
        onChange={(e) => onChange({ ...value, name: e.target.value })} />
      <div className="sp-row">
        <input className="sp-input" type="number" min={1} max={99} value={value.number} disabled={disabled}
          aria-label="Numero di maglia" placeholder="Numero"
          onChange={(e) => onChange({ ...value, number: e.target.value })} />
        <select className="sp-input" value={value.role} disabled={disabled} aria-label="Ruolo"
          onChange={(e) => onChange({ ...value, role: e.target.value })}>
          <option value="">Ruolo</option>
          {PLAYER_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
        </select>
      </div>
      <input className="sp-input" value={value.bio} maxLength={400} disabled={disabled}
        aria-label="Breve presentazione" placeholder="Breve presentazione (facoltativa)"
        onChange={(e) => onChange({ ...value, bio: e.target.value })} />
    </>
  );
}

export function RosterAdmin({ client }: { client: SupabaseClient }) {
  const [players, setPlayers] = useState<PlayerAdmin[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<Draft>(emptyDraft);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    setLoadError(null);
    fetchRosterAll(client)
      .then((rows) => { if (active) setPlayers(rows); })
      .catch((e: unknown) => { if (active) setLoadError(e instanceof Error ? e.message : 'Errore'); });
    return () => { active = false; };
  }, [client, tick]);

  function startEdit(p: PlayerAdmin) {
    setEditingId(p.id);
    setEditDraft({
      name: p.name, number: p.number === null ? '' : String(p.number),
      role: p.role ?? '', bio: p.bio ?? '', isActive: p.isActive,
    });
    setMsg(null);
  }

  async function run(action: () => Promise<void>, ok: string) {
    setBusy(true);
    setMsg(null);
    try {
      await action();
      setMsg({ ok: true, text: ok });
      setEditingId(null);
      setTick((n) => n + 1);
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Operazione non riuscita' });
    } finally {
      setBusy(false);
    }
  }

  function submitNew(e: FormEvent) {
    e.preventDefault();
    const r = validatePlayerForm(draft);
    if (!r.ok) { setMsg({ ok: false, text: r.error }); return; }
    run(async () => {
      await createPlayer(client, r.value);
      setDraft(emptyDraft);
    }, 'Giocatore aggiunto.');
  }

  function submitEdit(id: string, e: FormEvent) {
    e.preventDefault();
    const r = validatePlayerForm(editDraft);
    if (!r.ok) { setMsg({ ok: false, text: r.error }); return; }
    run(() => updatePlayer(client, id, { ...r.value, isActive: editDraft.isActive }), 'Giocatore aggiornato.');
  }

  return (
    <div className="sp-block">
      <h3 className="sp-sub">Rosa</h3>

      {loadError && <p role="alert" className="sp-error">{loadError}</p>}
      {players === null && !loadError && <p className="sp-meta">Caricamento rosa…</p>}
      {players !== null && players.length === 0 && <p className="sp-meta">Nessun giocatore.</p>}

      {players !== null && players.length > 0 && (
        <ul className="ra-list">
          {players.map((p) => (
            <li key={p.id} className={p.isActive ? 'ra-row' : 'ra-row ra-row--off'}>
              {editingId === p.id ? (
                <form className="sp-block" onSubmit={(e) => submitEdit(p.id, e)} noValidate>
                  <PlayerFields value={editDraft} onChange={setEditDraft} disabled={busy} />
                  <label className="ln-item">
                    <input type="checkbox" checked={editDraft.isActive} disabled={busy}
                      onChange={(e) => setEditDraft({ ...editDraft, isActive: e.target.checked })} />
                    <span>Attivo in rosa</span>
                  </label>
                  <div className="ra-actions">
                    <button type="submit" className="sp-submit" disabled={busy}>SALVA</button>
                    <button type="button" className="sp-close" onClick={() => setEditingId(null)}>Annulla</button>
                  </div>
                </form>
              ) : (
                <div className="ra-main">
                  <span className="ra-number">{p.number ?? '—'}</span>
                  <span className="ra-name">{p.name}{p.role ? ` · ${ROLE_LABEL[p.role] ?? p.role}` : ''}</span>
                  <span className="sp-meta">{p.isActive ? 'attivo' : 'disattivato'}</span>
                  <button type="button" className="sp-close" onClick={() => startEdit(p)}>Modifica</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <form className="sp-block" onSubmit={submitNew} noValidate>
        <h3 className="sp-sub">Nuovo giocatore</h3>
        <PlayerFields value={draft} onChange={setDraft} disabled={busy} />
        <button type="submit" className="sp-submit" disabled={busy}>AGGIUNGI GIOCATORE</button>
      </form>

      {msg && <p role={msg.ok ? 'status' : 'alert'} className={msg.ok ? 'sp-ok' : 'sp-error'}>{msg.text}</p>}
    </div>
  );
}
