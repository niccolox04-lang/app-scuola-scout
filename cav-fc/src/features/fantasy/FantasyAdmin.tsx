import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { addAdjustment, closeWindow, createSeason, fetchFantasyStaff, openWindow, setListing, setScoringRule, validateMatch,
  type FantasyState, type StaffOverview } from '../../services/fantasyService';
import { formatKickoff } from '../../lib/format';
import { ROLE_LABEL, RULE_LABEL } from './squad';

type Run = (action: () => Promise<unknown>, ok: string) => Promise<void>;

export function FantasyAdmin({ client, state, onChanged }: { client: SupabaseClient; state: FantasyState; onChanged: () => Promise<void> }) {
  const [data, setData] = useState<StaffOverview | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => fetchFantasyStaff(client).then(setData)
    .catch((e: unknown) => setMsg({ ok: false, text: e instanceof Error ? e.message : 'Errore' })), [client]);
  useEffect(() => { void load(); }, [load]);

  const run: Run = async (action, ok) => {
    setBusy(true);
    setMsg(null);
    try {
      await action();
      setMsg({ ok: true, text: ok });
      await Promise.all([load(), onChanged()]);
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Operazione non riuscita' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fx-rules">
      {msg && <p role={msg.ok ? 'status' : 'alert'} className={msg.ok ? 'sp-ok' : 'sp-error'}>{msg.text}</p>}
      <SeasonForm client={client} run={run} busy={busy} exists={!!state.season} />
      {state.season && data && (
        <>
          <section className="fx-card">
            <h2 className="md-sub">Listino</h2>
            {data.candidates.length === 0 && <p>Nessun calciatore ha ancora acconsentito. Compaiono qui quando lo fanno dal proprio Fantacalcio.</p>}
            {data.candidates.map((c) => <ListingRow key={c.player_id} client={client} c={c} run={run} busy={busy} />)}
          </section>
          <section className="fx-card">
            <h2 className="md-sub">Convalida partite</h2>
            {data.matches.length === 0 && <p>Nessuna partita conclusa in questa stagione.</p>}
            {data.matches.map((m) => (
              <div key={m.match_id} className="fx-row">
                <span><strong>{m.label}</strong><small>{m.needs_review ? 'Dati cambiati: da riconvalidare' : m.validated_at ? 'Convalidata' : 'Da convalidare'}{m.mvp_open ? ' · voto migliore ancora aperto' : ''}</small></span>
                <button type="button" className="sp-close is-success" disabled={busy}
                  onClick={() => run(() => validateMatch(client, m.match_id), 'Punteggi calcolati.')}>{m.validated_at ? 'Riconvalida' : 'Convalida'}</button>
              </div>
            ))}
          </section>
          <AdjustForm client={client} data={data} run={run} busy={busy} />
          <WindowForm client={client} data={data} run={run} busy={busy} />
          <section className="fx-card">
            <h2 className="md-sub">Valori dei punteggi</h2>
            <p>Modificabili solo prima della prima convalida.</p>
            {Object.entries(state.rules ?? {}).map(([code, points]) => (
              <label key={code} className="fx-row">{RULE_LABEL[code] ?? code}
                <input className="sp-input fx-num" type="number" min={-20} max={20} defaultValue={points} disabled={busy}
                  onBlur={(e) => { const v = Number(e.target.value); if (v !== points) void run(() => setScoringRule(client, code, v), 'Regola aggiornata.'); }} />
              </label>
            ))}
          </section>
        </>
      )}
    </div>
  );
}

function SeasonForm({ client, run, busy, exists }: { client: SupabaseClient; run: Run; busy: boolean; exists: boolean }) {
  const [f, setF] = useState({ name: '', format: 7, bench: 3, budget: 100, multiplier: 2, transfers: 2 });
  const [open, setOpen] = useState(!exists);
  const num = (key: 'bench' | 'budget' | 'multiplier' | 'transfers', label: string, min: number, max: number, step = 1) => (
    <label>{label}
      <input className="sp-input" type="number" min={min} max={max} step={step} value={f[key]} onChange={(e) => setF({ ...f, [key]: Number(e.target.value) })} />
    </label>
  );
  function submit(e: FormEvent) {
    e.preventDefault();
    if (exists && !window.confirm('Aprire una nuova stagione archivia quella in corso e le sue squadre. Continuare?')) return;
    void run(async () => { await createSeason(client, f); setOpen(false); }, 'Stagione aperta.');
  }
  if (!open) return <button type="button" className="sp-close" onClick={() => setOpen(true)}>Apri una nuova stagione</button>;
  return (
    <form className="fx-card fx-form" onSubmit={submit}>
      <h2 className="md-sub">Nuova stagione</h2>
      <label>Nome<input className="sp-input" value={f.name} maxLength={40} required onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
      <label>Formato
        <select className="sp-input" value={f.format} onChange={(e) => setF({ ...f, format: Number(e.target.value) })}>
          {[5, 7, 8, 11].map((n) => <option key={n} value={n}>Calcio a {n}</option>)}
        </select>
      </label>
      {num('bench', 'Posti in panchina', 0, 7)}
      {num('budget', 'Budget uguale per tutti', 20, 1000)}
      {num('multiplier', 'Moltiplicatore capitano', 1, 3, 0.5)}
      {num('transfers', 'Trasferimenti per finestra', 0, 18)}
      <button type="submit" className="sp-submit" disabled={busy || f.name.trim().length < 3}>APRI LA STAGIONE</button>
    </form>
  );
}

function ListingRow({ client, c, run, busy }: { client: SupabaseClient; c: StaffOverview['candidates'][number]; run: Run; busy: boolean }) {
  const [price, setPrice] = useState(c.price ?? 10);
  const [available, setAvailable] = useState(c.available ?? true);
  const [note, setNote] = useState(c.note ?? '');
  return (
    <div className="fx-listing">
      <strong>{c.name} <small>{ROLE_LABEL[c.role]}{c.price === null ? ' · non ancora in listino' : ''}</small></strong>
      <label>Prezzo<input className="sp-input fx-num" type="number" min={1} max={100} value={price} onChange={(e) => setPrice(Number(e.target.value))} /></label>
      <label className="ln-item"><input type="checkbox" checked={available} onChange={(e) => setAvailable(e.target.checked)} /><span>Disponibile</span></label>
      <input className="sp-input" placeholder="Nota breve (niente dettagli sanitari)" maxLength={120} value={note} onChange={(e) => setNote(e.target.value)} aria-label={`Nota per ${c.name}`} />
      <button type="button" className="sp-close" disabled={busy} onClick={() => run(() => setListing(client, c.player_id, price, available, note), 'Listino aggiornato.')}>Salva</button>
    </div>
  );
}

function AdjustForm({ client, data, run, busy }: { client: SupabaseClient; data: StaffOverview; run: Run; busy: boolean }) {
  const [match, setMatch] = useState('');
  const [player, setPlayer] = useState('');
  const [points, setPoints] = useState(1);
  const [reason, setReason] = useState('');
  return (
    <form className="fx-card fx-form" onSubmit={(e) => { e.preventDefault(); void run(async () => { await addAdjustment(client, match, player, points, reason); setReason(''); }, 'Correzione registrata.'); }}>
      <h2 className="md-sub">Correzione manuale</h2>
      <p>Solo per fatti verificati che il sistema non rileva. Non puoi correggere il tuo punteggio.</p>
      <select className="sp-input" value={match} onChange={(e) => setMatch(e.target.value)} aria-label="Partita">
        <option value="">Partita convalidata</option>
        {data.matches.filter((m) => m.validated_at).map((m) => <option key={m.match_id} value={m.match_id}>{m.label}</option>)}
      </select>
      <select className="sp-input" value={player} onChange={(e) => setPlayer(e.target.value)} aria-label="Giocatore">
        <option value="">Giocatore</option>
        {data.candidates.filter((c) => c.price !== null).map((c) => <option key={c.player_id} value={c.player_id}>{c.name}</option>)}
      </select>
      <input className="sp-input" type="number" min={-20} max={20} value={points} onChange={(e) => setPoints(Number(e.target.value))} aria-label="Punti" />
      <input className="sp-input" placeholder="Motivazione (obbligatoria)" value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} aria-label="Motivazione" />
      <button type="submit" className="sp-submit" disabled={busy || !match || !player || points === 0 || reason.trim().length < 5}>REGISTRA CORREZIONE</button>
    </form>
  );
}

function WindowForm({ client, data, run, busy }: { client: SupabaseClient; data: StaffOverview; run: Run; busy: boolean }) {
  const [opens, setOpens] = useState('');
  const [closes, setCloses] = useState('');
  return (
    <form className="fx-card fx-form" onSubmit={(e) => { e.preventDefault(); void run(() => openWindow(client, new Date(opens).toISOString(), new Date(closes).toISOString()), 'Finestra di mercato programmata.'); }}>
      <h2 className="md-sub">Mercato</h2>
      <label>Apertura<input className="sp-input" type="datetime-local" value={opens} onChange={(e) => setOpens(e.target.value)} required /></label>
      <label>Chiusura<input className="sp-input" type="datetime-local" value={closes} onChange={(e) => setCloses(e.target.value)} required /></label>
      <button type="submit" className="sp-submit" disabled={busy || !opens || !closes}>PROGRAMMA IL MERCATO</button>
      {data.windows.map((w) => (
        <div key={w.id} className="fx-row">
          <span>{formatKickoff(w.opens_at)} → {formatKickoff(w.closes_at)}</span>
          {Date.parse(w.closes_at) > Date.now() && <button type="button" className="sp-close is-danger" disabled={busy} onClick={() => run(() => closeWindow(client, w.id), 'Finestra chiusa.')}>Chiudi ora</button>}
        </div>
      ))}
    </form>
  );
}
