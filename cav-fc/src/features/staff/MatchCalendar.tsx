import { useState, type FormEvent } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createMatch, rescheduleMatch } from '../../services/matchService';
import { matchDraftError, type MatchDraft } from './matchDraft';
import { MatchSelect } from './MatchSelect';

const EMPTY: MatchDraft = { opponent: '', competition: '', kickoff: '', venue: '' };

// Calendario: nuova partita e spostamento di data. onChanged ricarica gli elenchi delle partite.
export function MatchCalendar({ client, onChanged }: { client: SupabaseClient; onChanged: () => void }) {
  const [draft, setDraft] = useState<MatchDraft>(EMPTY);
  const [atHome, setAtHome] = useState(true);
  const [derby, setDerby] = useState(false);
  const [moveId, setMoveId] = useState('');
  const [moveAt, setMoveAt] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function run(action: () => Promise<void>, ok: string) {
    setBusy(true);
    setMsg(null);
    try {
      await action();
      setMsg({ ok: true, text: ok });
      onChanged();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Operazione non riuscita' });
    } finally {
      setBusy(false);
    }
  }

  function create(e: FormEvent) {
    e.preventDefault();
    const invalid = matchDraftError(draft);
    if (invalid) { setMsg({ ok: false, text: invalid }); return; }
    run(async () => {
      await createMatch(client, { ...draft, kickoff: new Date(draft.kickoff).toISOString(), atHome, derby });
      setDraft(EMPTY);
    }, 'Partita inserita in calendario.');
  }

  const field = (key: keyof MatchDraft) => ({
    value: draft[key],
    disabled: busy,
    onChange: (e: { target: { value: string } }) => setDraft({ ...draft, [key]: e.target.value }),
  });

  return (
    <div className="sp-block">
      <h3 className="sp-sub">Calendario</h3>
      <form className="sp-block" onSubmit={create} noValidate>
        <input className="sp-input" placeholder="Avversario" aria-label="Avversario" maxLength={80} {...field('opponent')} />
        <input className="sp-input" placeholder="Competizione" aria-label="Competizione" maxLength={80} {...field('competition')} />
        <input className="sp-input" type="datetime-local" aria-label="Data e ora" {...field('kickoff')} />
        <input className="sp-input" placeholder="Campo (facoltativo)" aria-label="Campo" maxLength={120} {...field('venue')} />
        <label className="ln-item">
          <input type="checkbox" checked={atHome} disabled={busy} onChange={(e) => setAtHome(e.target.checked)} />
          <span>Il Cavour gioca in casa</span>
        </label>
        <label className="ln-item">
          <input type="checkbox" checked={derby} disabled={busy} onChange={(e) => setDerby(e.target.checked)} />
          <span>È un derby</span>
        </label>
        <button type="submit" className="sp-submit" disabled={busy}>CREA PARTITA</button>
      </form>

      <div className="sp-block">
        <h3 className="sp-sub">Sposta una partita</h3>
        <MatchSelect client={client} value={moveId} onChange={setMoveId} />
        <input className="sp-input" type="datetime-local" aria-label="Nuova data e ora" value={moveAt}
          disabled={busy} onChange={(e) => setMoveAt(e.target.value)} />
        <button type="button" className="sp-submit" disabled={busy || !moveId || !moveAt}
          onClick={() => run(async () => {
            await rescheduleMatch(client, moveId, new Date(moveAt).toISOString());
            setMoveAt('');
          }, 'Nuova data salvata: i convocati sono stati avvisati.')}>
          SALVA NUOVA DATA
        </button>
        <p className="sp-meta">Per rinviare o annullare usa lo stato in “Partita in corso”.</p>
      </div>
      {msg && <p role={msg.ok ? 'status' : 'alert'} className={msg.ok ? 'sp-ok' : 'sp-error'}>{msg.text}</p>}
    </div>
  );
}
