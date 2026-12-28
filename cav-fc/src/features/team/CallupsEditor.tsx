import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { MatchSelect } from '../staff/MatchSelect';
import {
  fetchCallupRoster, fetchCallups, setCallups,
  type CallupCandidate, type CallupEntry, type CallupStatus,
} from '../../services/teamOpsService';
import '../staff/staff.css';
import './teamops.css';

const STATUS_LABEL: Record<CallupStatus, string> = { called: 'Convocato', confirmed: 'Presente', declined: 'Non disponibile' };

// Convocazioni di una partita. Disponibile a capitano, coach e admin: il database rifiuta chiunque altro.
export function CallupsEditor({ client }: { client: SupabaseClient }) {
  const [matchId, setMatchId] = useState('');
  const [roster, setRoster] = useState<CallupCandidate[] | null>(null);
  const [saved, setSaved] = useState<Record<string, CallupEntry>>({});
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [tick, setTick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    fetchCallupRoster(client)
      .then(setRoster)
      .catch((e: unknown) => { setRoster([]); setMsg({ ok: false, text: e instanceof Error ? e.message : 'Rosa non disponibile' }); });
  }, [client]);

  useEffect(() => {
    if (!matchId) { setSaved({}); setSelected(new Set()); return; }
    let active = true;
    fetchCallups(client, matchId)
      .then((list) => {
        if (!active) return;
        const map: Record<string, CallupEntry> = {};
        for (const c of list) map[c.playerId] = c;
        setSaved(map);
        setSelected(new Set(list.map((c) => c.playerId)));
      })
      .catch((e: unknown) => { if (active) setMsg({ ok: false, text: e instanceof Error ? e.message : 'Errore' }); });
    return () => { active = false; };
  }, [client, matchId, tick]);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  async function save() {
    if (!matchId || busy) return;
    setBusy(true);
    setMsg(null);
    try {
      await setCallups(client, matchId, [...selected]);
      setMsg({ ok: true, text: `Convocazioni salvate: ${selected.size} giocatori. Chi ha già risposto mantiene la risposta.` });
      setTick((n) => n + 1);
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Salvataggio non riuscito' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="sp-block">
      <h3 className="sp-sub">Convocazioni</h3>
      <MatchSelect client={client} value={matchId} onChange={(v) => { setMatchId(v); setMsg(null); }} />
      {roster === null && <p className="sp-meta">Caricamento rosa…</p>}
      {roster !== null && roster.length === 0 && <p className="sp-meta">Nessun giocatore attivo in rosa.</p>}
      {matchId && roster !== null && roster.length > 0 && (
        <ul className="ln-list">
          {roster.map((p) => (
            <li key={p.playerId}>
              <label className="ln-item">
                <input type="checkbox" checked={selected.has(p.playerId)} onChange={() => toggle(p.playerId)} />
                <span>{p.number ? `${p.number} · ` : ''}{p.name}</span>
                {saved[p.playerId] && (
                  <span className={saved[p.playerId].status === 'confirmed' ? 'to-badge to-badge--ok' : saved[p.playerId].status === 'declined' ? 'to-badge to-badge--no' : 'to-badge'}>
                    {STATUS_LABEL[saved[p.playerId].status]}
                  </span>
                )}
              </label>
            </li>
          ))}
        </ul>
      )}
      {matchId && <p className="sp-meta">Convocati: {selected.size}. I giocatori collegati a un account vedono la convocazione e rispondono.</p>}
      <button type="button" className="sp-submit" disabled={!matchId || busy} onClick={save}>SALVA CONVOCAZIONI</button>
      {msg && <p role={msg.ok ? 'status' : 'alert'} className={msg.ok ? 'sp-ok' : 'sp-error'}>{msg.text}</p>}
    </div>
  );
}
