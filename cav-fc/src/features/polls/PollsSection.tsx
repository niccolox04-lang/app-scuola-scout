import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { castPollVote, createPoll, deletePoll, fetchPolls, type Poll } from '../../services/pollService';
import { formatKickoff } from '../../lib/format';
import { cleanOptions, MAX_OPTIONS, percent, pollDraftError } from './pollRules';
import './polls.css';

const message = (e: unknown) => (e instanceof Error ? e.message : 'Operazione non riuscita.');

// canManage mostra solo i comandi: il permesso vero è verificato nel database.
export function PollsSection({ client, canManage }: { client: SupabaseClient; canManage: boolean }) {
  const [polls, setPolls] = useState<Poll[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setPolls(await fetchPolls(client));
      setError(null);
    } catch (e) {
      setError(message(e));
    }
  }, [client]);

  useEffect(() => { void load(); }, [load]);

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await action();
      await load();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="po-wrap" aria-labelledby="po-title">
      <h2 id="po-title" className="db-section-title">Sondaggi</h2>
      {canManage && <PollForm client={client} onCreated={load} />}
      {error && <p role="alert" className="ml-error">{error}</p>}
      {!error && polls === null && <div className="ml-skeleton" aria-busy="true" aria-label="Caricamento sondaggi" />}
      {polls !== null && polls.length === 0 && <p className="ml-empty">Nessun sondaggio al momento.</p>}
      {polls?.map((p) => {
        const total = p.options.reduce((sum, o) => sum + (o.votes ?? 0), 0);
        const canVote = p.isOpen && p.myOption === null;
        return (
          <article key={p.id} className="po-card" aria-labelledby={`po-${p.id}`}>
            <p className={p.isOpen ? 'po-state po-state--open' : 'po-state'}>
              {p.isOpen ? `Aperto fino a ${formatKickoff(p.closesAt)}` : 'Chiuso'}
            </p>
            <h3 id={`po-${p.id}`} className="po-question">{p.question}</h3>
            <ul className="po-options">
              {p.options.map((o) => {
                const mine = p.myOption === o.id;
                const share = percent(o.votes ?? 0, total);
                return (
                  <li key={o.id}>
                    {canVote ? (
                      <button type="button" className="po-vote" disabled={busy}
                        onClick={() => run(() => castPollVote(client, p.id, o.id))}>{o.label}</button>
                    ) : (
                      <div className={mine ? 'po-result po-result--mine' : 'po-result'}>
                        <span>{o.label}{mine ? ' · il tuo voto' : ''}</span>
                        {p.resultsVisible && <strong>{share}%</strong>}
                        {p.resultsVisible && <progress max={100} value={share} aria-label={`${o.label}: ${share}%`} />}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            <footer className="po-foot">
              <span>{p.resultsVisible ? `${total} ${total === 1 ? 'voto' : 'voti'}` : 'I risultati compaiono dopo il voto.'}</span>
              {canManage && (
                <button type="button" className="sp-close is-danger" disabled={busy}
                  onClick={() => {
                    if (window.confirm('Eliminare il sondaggio e i suoi voti?')) void run(() => deletePoll(client, p.id));
                  }}>Elimina</button>
              )}
            </footer>
          </article>
        );
      })}
    </section>
  );
}

function PollForm({ client, onCreated }: { client: SupabaseClient; onCreated: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [closesAt, setClosesAt] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const invalid = pollDraftError(question, options, closesAt);
    if (invalid) { setError(invalid); return; }
    setBusy(true);
    setError(null);
    try {
      await createPoll(client, question.trim(), cleanOptions(options), new Date(closesAt).toISOString());
      setQuestion(''); setOptions(['', '']); setClosesAt(''); setOpen(false);
      await onCreated();
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  if (!open) return <button type="button" className="sp-close po-new" onClick={() => setOpen(true)}>+ Nuovo sondaggio</button>;

  return (
    <form className="po-card po-form" onSubmit={submit} noValidate>
      <label className="po-label">Domanda
        <input className="sp-input" value={question} maxLength={200} onChange={(e) => setQuestion(e.target.value)} />
      </label>
      {options.map((value, i) => (
        <label key={i} className="po-label">Opzione {i + 1}
          <input className="sp-input" value={value} maxLength={80}
            onChange={(e) => setOptions(options.map((o, j) => (j === i ? e.target.value : o)))} />
        </label>
      ))}
      {options.length < MAX_OPTIONS && (
        <button type="button" className="sp-close" onClick={() => setOptions([...options, ''])}>Aggiungi opzione</button>
      )}
      <label className="po-label">Chiusura
        <input className="sp-input" type="datetime-local" value={closesAt} onChange={(e) => setClosesAt(e.target.value)} />
      </label>
      {error && <p role="alert" className="ml-error">{error}</p>}
      <button type="submit" className="sp-submit" disabled={busy}>{busy ? 'PUBBLICO…' : 'PUBBLICA SONDAGGIO'}</button>
      <button type="button" className="sp-close" onClick={() => setOpen(false)}>Annulla</button>
    </form>
  );
}
