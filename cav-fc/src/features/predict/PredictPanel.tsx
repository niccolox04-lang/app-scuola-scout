import { useCallback, useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchOpenQuestions, submitPrediction, type QuestionRow } from '../../services/predictionService';
import { isQuestionOpen } from './questionState';
import { formatKickoff } from '../../lib/format';
import './predict.css';

export function PredictPanel({ client }: { client: SupabaseClient }) {
  const [rows, setRows] = useState<QuestionRow[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ id: string; text: string; ok: boolean } | null>(null);

  const load = useCallback(async () => {
    try {
      setRows(await fetchOpenQuestions(client));
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Errore sconosciuto');
    }
  }, [client]);

  useEffect(() => {
    load();
  }, [load]);

  async function pick(q: QuestionRow, option: string) {
    setBusyId(q.questionId);
    setNotice(null);
    try {
      await submitPrediction(client, q.questionId, option);
      setNotice({ id: q.questionId, text: 'Pronostico salvato', ok: true });
      await load();
    } catch (err) {
      setNotice({
        id: q.questionId,
        text: err instanceof Error ? err.message : 'Salvataggio non riuscito',
        ok: false,
      });
    } finally {
      setBusyId(null);
    }
  }

  if (loadError) {
    return <p role="alert" className="pp-error">Impossibile caricare i pronostici: {loadError}</p>;
  }
  if (rows === null) {
    return <div className="pp-skeleton" aria-busy="true" aria-label="Caricamento pronostici" />;
  }
  if (rows.length === 0) {
    return <p className="pp-empty">Nessuna domanda di pronostico al momento.</p>;
  }

  const now = Date.now();

  return (
    <div className="pp-list">
      {rows.map((q) => {
        const open = isQuestionOpen(q.status, q.closesAt, now);
        const settled = q.status === 'settled';
        return (
          <article key={q.questionId} className="pp-card" aria-labelledby={`q-${q.questionId}`}>
            <header className="pp-head">
              <h3 id={`q-${q.questionId}`} className="pp-prompt">{q.prompt}</h3>
              <span className="pp-points">+{q.points} PT</span>
            </header>

            <div className="pp-options" role="group" aria-label={q.prompt}>
              {q.options.map((opt) => {
                const mine = q.myOption === opt;
                const correct = settled && q.correctOption === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    className="pp-option"
                    aria-pressed={mine}
                    data-correct={correct || undefined}
                    disabled={!open || busyId === q.questionId}
                    onClick={() => pick(q, opt)}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>

            <p className="pp-meta">
              {settled
                ? `Risultato: ${q.correctOption ?? '—'}`
                : open
                  ? `Puoi modificare fino alle ${formatKickoff(q.closesAt)}`
                  : 'Pronostici chiusi'}
            </p>

            {notice?.id === q.questionId && (
              <p role="status" className={notice.ok ? 'pp-ok' : 'pp-error'}>{notice.text}</p>
            )}
          </article>
        );
      })}
    </div>
  );
}
