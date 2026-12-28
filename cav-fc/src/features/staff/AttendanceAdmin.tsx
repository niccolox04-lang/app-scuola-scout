import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { MatchSelect } from './MatchSelect';
import { fetchAttendance, type AttendanceRow } from '../../services/attendanceService';
import { voidAttendance } from '../../services/staffService';
import { formatKickoff } from '../../lib/format';

const REASON_MIN = 3;

export function AttendanceAdmin({ client }: { client: SupabaseClient }) {
  const [matchId, setMatchId] = useState('');
  const [rows, setRows] = useState<AttendanceRow[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [busyUser, setBusyUser] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!matchId) { setRows(null); return; }
    let active = true;
    setLoadError(null);
    fetchAttendance(client, matchId)
      .then((r) => { if (active) setRows(r); })
      .catch((e: unknown) => { if (active) setLoadError(e instanceof Error ? e.message : 'Errore'); });
    return () => { active = false; };
  }, [client, matchId, tick]);

  async function annul(userId: string) {
    const reason = (reasons[userId] ?? '').trim();
    if (reason.length < REASON_MIN) {
      setMsg({ ok: false, text: `Il motivo deve avere almeno ${REASON_MIN} caratteri.` });
      return;
    }
    setBusyUser(userId);
    setMsg(null);
    try {
      await voidAttendance(client, matchId, userId, reason);
      setMsg({ ok: true, text: 'Presenza annullata: punti stornati e operazione registrata.' });
      setReasons((r) => { const n = { ...r }; delete n[userId]; return n; });
      setTick((n) => n + 1);
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Annullamento non riuscito' });
    } finally {
      setBusyUser(null);
    }
  }

  const active = rows?.filter((r) => !r.voided).length ?? 0;

  return (
    <div className="sp-block">
      <h3 className="sp-sub">Presenze</h3>
      <MatchSelect client={client} value={matchId} onChange={(v) => { setMatchId(v); setMsg(null); }} />

      {loadError && <p role="alert" className="sp-error">{loadError}</p>}
      {matchId && rows === null && !loadError && <p className="sp-meta">Caricamento presenze…</p>}
      {rows !== null && (
        <p className="sp-meta">
          Presenze valide: {active} · totale registrazioni: {rows.length}
        </p>
      )}

      {rows !== null && rows.length === 0 && <p className="sp-meta">Nessuna presenza registrata per questa partita.</p>}

      {rows !== null && rows.length > 0 && (
        <ul className="ra-list">
          {rows.map((r) => (
            <li key={r.userId} className={r.voided ? 'ra-row ra-row--off' : 'ra-row'}>
              <div className="ra-main">
                <span className="ra-name">{r.nickname ?? 'senza nickname'}</span>
                <span className="sp-meta">
                  {formatKickoff(r.verifiedAt)} · {r.method === 'qr' ? 'QR' : 'codice'}
                </span>
              </div>
              {r.voided ? (
                <p className="sp-meta">Annullata: {r.voidReason}</p>
              ) : (
                <div className="ra-actions">
                  <input className="sp-input" placeholder="Motivo dell’annullamento" value={reasons[r.userId] ?? ''}
                    aria-label={`Motivo per ${r.nickname ?? 'partecipante'}`}
                    onChange={(e) => setReasons((prev) => ({ ...prev, [r.userId]: e.target.value }))} />
                  <button type="button" className="sp-close is-danger" disabled={busyUser === r.userId}
                    onClick={() => annul(r.userId)}>Annulla presenza</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {msg && <p role={msg.ok ? 'status' : 'alert'} className={msg.ok ? 'sp-ok' : 'sp-error'}>{msg.text}</p>}
    </div>
  );
}
