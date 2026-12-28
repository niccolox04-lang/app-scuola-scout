import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { MatchSelect } from './MatchSelect';
import { fetchRoster, type Player } from '../../services/teamService';
import { fetchMatchCenter, setMatchSquad } from '../../services/liveService';

type Slot = 'out' | 'starter' | 'bench';
const NEXT: Record<Slot, Slot> = { out: 'starter', starter: 'bench', bench: 'out' };
const LABEL: Record<Slot, string> = { out: 'Non convocato', starter: 'Titolare', bench: 'Panchina' };

export function LineupEditor({ client }: { client: SupabaseClient }) {
  const [matchId, setMatchId] = useState('');
  const [roster, setRoster] = useState<Player[]>([]);
  const [slots, setSlots] = useState<Record<string, Slot>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    fetchRoster(client).then(setRoster).catch(() => setRoster([]));
  }, [client]);

  useEffect(() => {
    if (!matchId) { setSlots({}); return; }
    fetchMatchCenter(client, matchId)
      .then((c) => setSlots(Object.fromEntries(c.squad.map((p) => [p.player_id, p.starter ? 'starter' : 'bench'] as const))))
      .catch((e: unknown) => setMsg({ ok: false, text: e instanceof Error ? e.message : 'Errore' }));
  }, [client, matchId]);

  const ids = (s: Slot) => Object.entries(slots).filter(([, v]) => v === s).map(([k]) => k);
  const starters = ids('starter');
  const bench = ids('bench');

  async function save() {
    if (!matchId || starters.length + bench.length === 0 || busy) return;
    setBusy(true);
    setMsg(null);
    try {
      await setMatchSquad(client, matchId, starters, bench);
      setMsg({ ok: true, text: `Formazione salvata: ${starters.length} titolari, ${bench.length} in panchina.` });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Salvataggio non riuscito' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="sp-block">
      <h3 className="sp-sub">Formazione</h3>
      <MatchSelect client={client} value={matchId} onChange={setMatchId} />
      {matchId && (
        <ul className="ln-list">
          {roster.map((p) => {
            const slot = slots[p.id] ?? 'out';
            return (
              <li key={p.id}>
                <button type="button" className="ln-item" aria-label={`${p.name}: ${LABEL[slot]}. Tocca per cambiare`}
                  onClick={() => setSlots((prev) => ({ ...prev, [p.id]: NEXT[prev[p.id] ?? 'out'] }))}>
                  <span>{p.number ? `${p.number} · ` : ''}{p.name}</span>
                  <small>{LABEL[slot]}</small>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {matchId && <p className="sp-meta">Titolari: {starters.length} · Panchina: {bench.length}. Tocca un giocatore per passare tra non convocato, titolare e panchina. La votazione MVP è aperta solo a chi è sceso in campo.</p>}
      <button type="button" className="sp-submit" disabled={!matchId || starters.length + bench.length === 0 || busy} onClick={save}>
        SALVA FORMAZIONE
      </button>
      {msg && <p role={msg.ok ? 'status' : 'alert'} className={msg.ok ? 'sp-ok' : 'sp-error'}>{msg.text}</p>}
    </div>
  );
}
