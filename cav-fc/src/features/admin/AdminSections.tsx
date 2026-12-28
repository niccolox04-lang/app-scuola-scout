import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import * as admin from '../../services/adminService';
import './admin.css';

function useLoad<T>(load: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let active = true;
    setError(null);
    load()
      .then((d) => { if (active) setData(d); })
      .catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : 'Errore'); });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  return { data, error, reload: () => setTick((n) => n + 1) };
}

export function OverviewSection({ client }: { client: SupabaseClient }) {
  const { data, error } = useLoad(() => admin.fetchOverview(client), [client]);
  if (error) return <p role="alert" className="ad-error">{error}</p>;
  if (!data) return <p className="ad-note">Caricamento…</p>;
  const tiles: Array<[string, number]> = [
    ['Utenti', data.usersTotal], ['Attivi (7 giorni)', data.active7d],
    ['Pronostici', data.predictionsTotal], ['Presenze', data.attendancesTotal],
    ['Partite terminate', data.matchesFinished], ['Segnalazioni aperte', data.openReports],
  ];
  return (
    <div className="ad-grid">
      {tiles.map(([label, value]) => (
        <div key={label} className="ad-tile">
          <span className="ad-meta">{label}</span>
          <span className="ad-tile-value">{value}</span>
        </div>
      ))}
    </div>
  );
}

export function UsersSection({ client }: { client: SupabaseClient }) {
  const [search, setSearch] = useState('');
  const [reason, setReason] = useState('');
  const [offset, setOffset] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);
  const { data, error, reload } = useLoad(() => admin.listUsers(client, search, offset), [client, search, offset]);

  async function run(action: () => Promise<void>, ok: string) {
    setMsg(null);
    try {
      await action();
      setMsg(ok);
      reload();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Operazione non riuscita');
    }
  }

  const reasonOk = reason.trim().length >= 3;

  return (
    <div className="ad-wrap">
      <input className="ad-input" placeholder="Cerca per nickname" value={search} aria-label="Cerca utente"
        onChange={(e) => { setSearch(e.target.value); setOffset(0); }} />
      <input className="ad-input" placeholder="Motivo (obbligatorio per sospendere o riattivare)" value={reason}
        aria-label="Motivo" onChange={(e) => setReason(e.target.value)} />
      {msg && <p role="status" className="ad-ok">{msg}</p>}
      {error && <p role="alert" className="ad-error">{error}</p>}
      {data === null && !error && <p className="ad-note">Caricamento…</p>}
      {data && data.length === 0 && <p className="ad-note">Nessun utente.</p>}

      {data && data.length > 0 && (
        <ul className="ad-list">
          {data.map((u) => {
            const isStaffRole = u.roles.includes('coach');
            const isAdminRole = u.roles.includes('admin');
            return (
              <li key={u.id} className="ad-row">
                <div className="ad-row-main">
                  <strong>{u.nickname ?? 'senza nickname'}</strong>
                  <span className="ad-meta">{u.classLabel ?? 'classe —'} · {u.status === 'active' ? 'attivo' : 'sospeso'}</span>
                </div>
                <span className="ad-meta">Ruoli: {u.roles.join(', ') || '—'}</span>
                <div className="ad-actions">
                  <button type="button" className={u.status === 'active' ? 'ad-btn ad-btn--danger' : 'ad-btn is-success'}
                    disabled={!reasonOk}
                    onClick={() => run(() => admin.setUserStatus(client, u.id, u.status === 'active' ? 'suspended' : 'active', reason),
                      u.status === 'active' ? 'Utente sospeso.' : 'Utente riattivato.')}>
                    {u.status === 'active' ? 'Sospendi' : 'Riattiva'}
                  </button>
                  {!isAdminRole && (
                    <button type="button" className={isStaffRole ? 'ad-btn ad-btn--danger' : 'ad-btn is-success'}
                      onClick={() => {
                        if (isStaffRole && !window.confirm(`Rimuovere il ruolo di coach a ${u.nickname ?? 'questo utente'}?`)) return;
                        run(() => admin.setUserRole(client, u.id, 'coach', !isStaffRole),
                          isStaffRole ? 'Ruolo coach rimosso.' : 'Ruolo coach assegnato.');
                      }}>
                      {isStaffRole ? 'Rimuovi coach' : 'Rendi coach'}
                    </button>
                  )}
                  {u.roles.includes('captain') && (
                    <button type="button" className="ad-btn ad-btn--danger"
                      onClick={() => {
                        if (!window.confirm(`Revocare il ruolo di capitano a ${u.nickname ?? 'questo utente'}?`)) return;
                        run(() => admin.setUserRole(client, u.id, 'captain', false), 'Ruolo capitano revocato.');
                      }}>
                      Revoca capitano
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <div className="ad-actions">
        <button type="button" className="ad-btn" disabled={offset === 0} onClick={() => setOffset((o) => Math.max(0, o - 20))}>Precedenti</button>
        <button type="button" className="ad-btn" disabled={!data || data.length < 20} onClick={() => setOffset((o) => o + 20)}>Successivi</button>
      </div>
    </div>
  );
}

export function PointsSection({ client }: { client: SupabaseClient }) {
  const { data, error, reload } = useLoad(() => admin.listPointRules(client), [client]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);

  async function save(code: string) {
    const value = Number(drafts[code]);
    setMsg(null);
    try {
      await admin.setPointRule(client, code, value);
      setMsg(`Regola “${code}” aggiornata a ${value} punti. Vale per le assegnazioni future.`);
      setDrafts((d) => { const n = { ...d }; delete n[code]; return n; });
      reload();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Aggiornamento non riuscito');
    }
  }

  if (error) return <p role="alert" className="ad-error">{error}</p>;
  if (!data) return <p className="ad-note">Caricamento…</p>;
  return (
    <div className="ad-wrap">
      <ul className="ad-list">
        {data.map((r) => (
          <li key={r.code} className="ad-row">
            <div className="ad-row-main">
              <strong>{r.description}</strong>
              <span className="ad-meta">{r.code}</span>
            </div>
            <div className="ad-points">
              <input className="ad-input" type="number" min={0} max={1000}
                value={drafts[r.code] ?? String(r.points)} aria-label={`Punti per ${r.description}`}
                onChange={(e) => setDrafts((d) => ({ ...d, [r.code]: e.target.value }))} />
              <button type="button" className="ad-btn"
                disabled={drafts[r.code] === undefined || drafts[r.code] === String(r.points)}
                onClick={() => save(r.code)}>Salva</button>
            </div>
          </li>
        ))}
      </ul>
      {msg && <p role="status" className="ad-ok">{msg}</p>}
    </div>
  );
}

const REPORT_FILTERS = [
  { value: 'open', label: 'Aperte' },
  { value: 'reviewed', label: 'Esaminate' },
  { value: 'actioned', label: 'Azione presa' },
  { value: 'dismissed', label: 'Archiviate' },
];

export function ReportsSection({ client }: { client: SupabaseClient }) {
  const [filter, setFilter] = useState('open');
  const { data, error, reload } = useLoad(() => admin.listReports(client, filter), [client, filter]);
  const [msg, setMsg] = useState<string | null>(null);

  async function set(id: string, status: 'reviewed' | 'dismissed' | 'actioned') {
    setMsg(null);
    try {
      await admin.setReportStatus(client, id, status);
      reload();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Aggiornamento non riuscito');
    }
  }

  return (
    <div className="ad-wrap">
      <div className="ad-tabs">
        {REPORT_FILTERS.map((f) => (
          <button key={f.value} type="button" className="ad-tab" aria-pressed={filter === f.value}
            onClick={() => setFilter(f.value)}>{f.label}</button>
        ))}
      </div>
      {error && <p role="alert" className="ad-error">{error}</p>}
      {data === null && !error && <p className="ad-note">Caricamento…</p>}
      {data && data.length === 0 && <p className="ad-note">Nessuna segnalazione.</p>}
      {data && data.length > 0 && (
        <ul className="ad-list">
          {data.map((r) => (
            <li key={r.id} className="ad-row">
              <div className="ad-row-main">
                <strong>{r.targetType}</strong>
                <span className="ad-meta">{new Date(r.createdAt).toLocaleDateString('it-IT')}</span>
              </div>
              <p className="ad-note">{r.reason}</p>
              {r.status === 'open' && (
                <div className="ad-actions">
                  <button type="button" className="ad-btn" onClick={() => set(r.id, 'reviewed')}>Esaminata</button>
                  <button type="button" className="ad-btn" onClick={() => set(r.id, 'actioned')}>Azione presa</button>
                  <button type="button" className="ad-btn" onClick={() => set(r.id, 'dismissed')}>Archivia</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {msg && <p role="alert" className="ad-error">{msg}</p>}
    </div>
  );
}

export function AuditSection({ client }: { client: SupabaseClient }) {
  const [offset, setOffset] = useState(0);
  const { data, error } = useLoad(() => admin.listAudit(client, offset), [client, offset]);
  return (
    <div className="ad-wrap">
      {error && <p role="alert" className="ad-error">{error}</p>}
      {data === null && !error && <p className="ad-note">Caricamento…</p>}
      {data && data.length === 0 && <p className="ad-note">Nessun evento.</p>}
      {data && data.length > 0 && (
        <ul className="ad-list">
          {data.map((a, i) => (
            <li key={`${a.occurredAt}-${i}`} className="ad-row">
              <div className="ad-row-main">
                <strong>{a.action}</strong>
                <span className="ad-meta">{new Date(a.occurredAt).toLocaleString('it-IT', { timeZone: 'Europe/Rome' })}</span>
              </div>
              <span className="ad-meta">{a.actorNickname ?? 'sistema'} · {a.entityType}{a.entityId ? ` ${a.entityId.slice(0, 8)}` : ''}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="ad-actions">
        <button type="button" className="ad-btn" disabled={offset === 0} onClick={() => setOffset((o) => Math.max(0, o - 50))}>Più recenti</button>
        <button type="button" className="ad-btn" disabled={!data || data.length < 50} onClick={() => setOffset((o) => o + 50)}>Meno recenti</button>
      </div>
    </div>
  );
}
