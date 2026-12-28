import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { approveClaim, fetchClaims, rejectClaim, type ClaimRow } from '../../services/playerService';
import { fetchRosterAll, type PlayerAdmin } from '../../services/teamService';
import { formatKickoff } from '../../lib/format';
import './admin.css';

type Status = 'pending' | 'approved' | 'rejected';
const TABS: Array<{ key: Status; label: string }> = [
  { key: 'pending', label: 'In attesa' },
  { key: 'approved', label: 'Approvate' },
  { key: 'rejected', label: 'Rifiutate' },
];

// Riconoscimento dei giocatori. L'approvazione non pubblica nulla: il profilo nasce privato.
export function PlayerClaimsSection({ client }: { client: SupabaseClient }) {
  const [status, setStatus] = useState<Status>('pending');
  const [claims, setClaims] = useState<ClaimRow[] | null>(null);
  const [squad, setSquad] = useState<PlayerAdmin[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [choice, setChoice] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    setError(null);
    Promise.all([fetchClaims(client, status), fetchRosterAll(client)])
      .then(([c, s]) => { if (active) { setClaims(c); setSquad(s); } })
      .catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : 'Errore'); });
    return () => { active = false; };
  }, [client, status, tick]);

  // Solo record attivi e ancora liberi: uno stesso record non può essere collegato a due account
  const free = squad.filter((p) => p.isActive && !p.isLinked);

  async function decide(claim: ClaimRow, approve: boolean) {
    const note = (notes[claim.claimId] ?? '').trim();
    setMsg(null);
    if (note.length < 3) { setMsg({ ok: false, text: 'Scrivi una motivazione di almeno 3 caratteri.' }); return; }
    if (approve && !choice[claim.claimId]) { setMsg({ ok: false, text: 'Scegli il record sportivo da collegare.' }); return; }
    setBusy(claim.claimId);
    try {
      if (approve) await approveClaim(client, claim.claimId, choice[claim.claimId], note);
      else await rejectClaim(client, claim.claimId, note);
      setMsg({ ok: true, text: approve ? 'Richiesta approvata. Il profilo è privato finché il giocatore non lo pubblica.' : 'Richiesta rifiutata.' });
      setTick((n) => n + 1);
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Decisione non riuscita' });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="ad-wrap">
      <div className="ad-tabs" role="group" aria-label="Stato delle richieste">
        {TABS.map((t) => (
          <button key={t.key} type="button" className="ad-tab" aria-pressed={status === t.key}
            onClick={() => setStatus(t.key)}>{t.label}</button>
        ))}
      </div>
      <p className="ad-note">
        Verifica l’identità sportiva del richiedente con la squadra prima di approvare. Vedi nickname e classe, mai l’email.
      </p>
      {error && <p role="alert" className="ad-error">{error}</p>}
      {claims === null && !error && <p className="ad-note">Caricamento…</p>}
      {claims !== null && claims.length === 0 && <p className="ad-note">Nessuna richiesta.</p>}

      {claims !== null && claims.length > 0 && (
        <ul className="ad-list">
          {claims.map((c) => (
            <li key={c.claimId} className="ad-row">
              <div className="ad-row-main">
                <strong>{c.nickname ?? 'senza nickname'}</strong>
                <span className="ad-meta">{c.classLabel ?? 'classe —'} · {formatKickoff(c.requestedAt)}</span>
              </div>
              {c.decisionNote && <p className="ad-note">Motivazione: {c.decisionNote}</p>}
              {status === 'pending' && (
                <>
                  <select className="ad-input" aria-label="Record sportivo da collegare"
                    value={choice[c.claimId] ?? ''}
                    onChange={(e) => setChoice({ ...choice, [c.claimId]: e.target.value })}>
                    <option value="">Scegli il record sportivo</option>
                    {free.map((p) => (
                      <option key={p.id} value={p.id}>{p.number ? `${p.number} · ` : ''}{p.name}</option>
                    ))}
                  </select>
                  <input className="ad-input" placeholder="Motivazione (obbligatoria)" aria-label="Motivazione"
                    value={notes[c.claimId] ?? ''}
                    onChange={(e) => setNotes({ ...notes, [c.claimId]: e.target.value })} />
                  <div className="ad-actions">
                    <button type="button" className="ad-btn is-success" disabled={busy === c.claimId}
                      onClick={() => decide(c, true)}>Approva</button>
                    <button type="button" className="ad-btn ad-btn--danger" disabled={busy === c.claimId}
                      onClick={() => decide(c, false)}>Rifiuta</button>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {msg && <p role={msg.ok ? 'status' : 'alert'} className={msg.ok ? 'ad-ok' : 'ad-error'}>{msg.text}</p>}
    </div>
  );
}
