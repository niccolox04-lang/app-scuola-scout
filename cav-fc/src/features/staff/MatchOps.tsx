import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { MatchSelect } from './MatchSelect';
import { MATCH_STATUSES, STATUS_LABEL, type MatchStatus } from '../football/matchStatus';
import { EVENT_KINDS, EVENT_LABEL, EVENT_ICON, labelForEvent, type EventKind } from '../football/eventKinds';
import { setMatchResult, addMatchEvent } from '../../services/matchService';
import { fetchMatchCenter, deleteMatchEvent, setMatchStat, STAT_LABEL, type MatchCenter } from '../../services/liveService';
import { fetchRoster, type Player } from '../../services/teamService';

const NEEDS_RELATED: EventKind[] = ['goal', 'penalty_goal', 'substitution'];

export function MatchOps({ client }: { client: SupabaseClient }) {
  const [matchId, setMatchId] = useState('');
  const [status, setStatus] = useState<MatchStatus>('live');
  const [home, setHome] = useState('');
  const [away, setAway] = useState('');
  const [roster, setRoster] = useState<Player[]>([]);
  const [playerId, setPlayerId] = useState('');
  const [relatedId, setRelatedId] = useState('');
  const [minute, setMinute] = useState('');
  const [kind, setKind] = useState<EventKind>('goal');
  const [center, setCenter] = useState<MatchCenter | null>(null);
  const [statKey, setStatKey] = useState('shots');
  const [statCav, setStatCav] = useState('');
  const [statOpp, setStatOpp] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetchRoster(client).then(setRoster).catch(() => setRoster([]));
  }, [client]);

  const refresh = useCallback(async () => {
    if (!matchId) { setCenter(null); return; }
    try { setCenter(await fetchMatchCenter(client, matchId)); } catch { setCenter(null); }
  }, [client, matchId]);
  useEffect(() => { void refresh(); }, [refresh]);

  const scoreNeeded = status === 'live' || status === 'half_time' || status === 'finished';

  async function run(action: () => Promise<void>, ok: string) {
    if (busy) return;
    setBusy(true);
    setMsg(null);
    try {
      await action();
      setMsg({ ok: true, text: ok });
      await refresh();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Operazione non riuscita' });
    } finally {
      setBusy(false);
    }
  }

  const sendResult = (next: MatchStatus) => run(() => setMatchResult(client, {
    matchId, status: next, home: home === '' ? null : Number(home), away: away === '' ? null : Number(away),
  }), 'Partita aggiornata.');

  function saveResult(e: FormEvent) { e.preventDefault(); if (matchId) void sendResult(status); }

  function saveEvent(e: FormEvent) {
    e.preventDefault();
    const m = Number(minute);
    if (!matchId || !Number.isInteger(m) || m < 0 || m > 130) return;
    void run(async () => {
      await addMatchEvent(client, { matchId, minute: m, kind, playerId: playerId || null, relatedId: NEEDS_RELATED.includes(kind) ? relatedId || null : null });
      setMinute('');
      setRelatedId('');
    }, 'Evento registrato.');
  }

  function saveStat(e: FormEvent) {
    e.preventDefault();
    const a = Number(statCav);
    const b = Number(statOpp);
    if (!matchId || !Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0) return;
    void run(() => setMatchStat(client, matchId, statKey, a, b), 'Statistica salvata.');
  }

  const relatedLabel = kind === 'substitution' ? 'Giocatore che entra' : 'Assist (facoltativo)';

  return (
    <div className="sp-block">
      <h3 className="sp-sub">Partita in corso</h3>
      <MatchSelect client={client} value={matchId} onChange={setMatchId} />

      {matchId && center && (
        <div className="sp-row" role="group" aria-label="Cambio rapido di fase">
          <button type="button" className="sp-close" disabled={busy || center.status === 'live'} onClick={() => { setStatus('live'); void sendResult('live'); }}>Inizio / ripresa</button>
          <button type="button" className="sp-close" disabled={busy || center.status === 'half_time'} onClick={() => { setStatus('half_time'); void sendResult('half_time'); }}>Intervallo</button>
          <button type="button" className="sp-close is-danger" disabled={busy || center.status === 'finished'} onClick={() => { setStatus('finished'); void sendResult('finished'); }}>Fine partita</button>
        </div>
      )}

      <form className="sp-block" onSubmit={saveResult} noValidate>
        <select className="sp-input" value={status} onChange={(e) => setStatus(e.target.value as MatchStatus)} aria-label="Stato">
          {MATCH_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
        </select>
        <div className="sp-row">
          <input className="sp-input" type="number" min={0} max={99} value={home}
            onChange={(e) => setHome(e.target.value)} aria-label="Gol casa" disabled={!scoreNeeded && home === ''} />
          <input className="sp-input" type="number" min={0} max={99} value={away}
            onChange={(e) => setAway(e.target.value)} aria-label="Gol ospiti" disabled={!scoreNeeded && away === ''} />
        </div>
        <button type="submit" className="sp-submit" disabled={!matchId || busy}>AGGIORNA PARTITA</button>
      </form>

      <form className="sp-block" onSubmit={saveEvent} noValidate>
        <h3 className="sp-sub">Evento</h3>
        <div className="sp-row">
          <input className="sp-input" type="number" min={0} max={130} placeholder="Minuto" value={minute}
            onChange={(e) => setMinute(e.target.value)} aria-label="Minuto" />
          <select className="sp-input" value={kind} onChange={(e) => setKind(e.target.value as EventKind)} aria-label="Tipo evento">
            {EVENT_KINDS.map((k) => <option key={k} value={k}>{EVENT_LABEL[k]}</option>)}
          </select>
        </div>
        <select className="sp-input" value={playerId} onChange={(e) => setPlayerId(e.target.value)} aria-label="Giocatore">
          <option value="">Nessun giocatore (avversario)</option>
          {roster.map((p) => <option key={p.id} value={p.id}>{p.number ? `${p.number} · ` : ''}{p.name}</option>)}
        </select>
        {NEEDS_RELATED.includes(kind) && (
          <select className="sp-input" value={relatedId} onChange={(e) => setRelatedId(e.target.value)} aria-label={relatedLabel}>
            <option value="">{relatedLabel}</option>
            {roster.filter((p) => p.id !== playerId).map((p) => <option key={p.id} value={p.id}>{p.number ? `${p.number} · ` : ''}{p.name}</option>)}
          </select>
        )}
        <button type="submit" className="sp-submit" disabled={!matchId || minute === '' || busy}>REGISTRA EVENTO</button>
        <p className="sp-meta">Gli eventi sono accettati solo a partita in corso, all’intervallo o conclusa, e non possono superare il risultato.</p>
      </form>

      {center && center.events.length > 0 && (
        <ul className="ln-list" aria-label="Eventi registrati">
          {center.events.map((ev) => (
            <li key={ev.id} className="ln-item">
              <span>{ev.minute ?? '—'}’ {EVENT_ICON[ev.kind as EventKind] ?? ''} {labelForEvent(ev.kind)}{ev.player ? ` · ${ev.player}` : ''}{ev.related ? ` (${ev.related})` : ''}</span>
              <button type="button" className="sp-close is-danger" disabled={busy}
                onClick={() => void run(() => deleteMatchEvent(client, ev.id), 'Evento eliminato.')}>Elimina</button>
            </li>
          ))}
        </ul>
      )}

      {matchId && (
        <form className="sp-block" onSubmit={saveStat} noValidate>
          <h3 className="sp-sub">Statistica</h3>
          <select className="sp-input" value={statKey} onChange={(e) => setStatKey(e.target.value)} aria-label="Statistica">
            {Object.entries(STAT_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <div className="sp-row">
            <input className="sp-input" type="number" min={0} max={999} value={statCav} onChange={(e) => setStatCav(e.target.value)} aria-label="Valore Cavour" placeholder="Cavour" />
            <input className="sp-input" type="number" min={0} max={999} value={statOpp} onChange={(e) => setStatOpp(e.target.value)} aria-label="Valore avversari" placeholder="Avversari" />
          </div>
          <button type="submit" className="sp-submit" disabled={busy || statCav === '' || statOpp === ''}>SALVA STATISTICA</button>
        </form>
      )}

      {msg && <p role={msg.ok ? 'status' : 'alert'} className={msg.ok ? 'sp-ok' : 'sp-error'}>{msg.text}</p>}
    </div>
  );
}
