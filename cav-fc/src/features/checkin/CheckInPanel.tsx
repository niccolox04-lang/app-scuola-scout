import { useState, type FormEvent } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { checkIn } from '../../services/staffService';
import { isSixDigitCode } from './code';
import './checkin.css';

interface Props {
  client: SupabaseClient;
  // Token arrivato dal QR (parametro ?t=). Assente se l'utente apre il pannello dalla dashboard.
  initialToken: string | null;
  onClose: () => void;
}

export function CheckInPanel({ client, initialToken, onClose }: Props) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  async function run(input: { token: string | null; code: string | null }) {
    setBusy(true);
    setResult(null);
    try {
      await checkIn(client, input);
      setResult({ ok: true, text: 'Presenza registrata. Buona partita!' });
    } catch (err) {
      setResult({ ok: false, text: err instanceof Error ? err.message : 'Registrazione non riuscita.' });
    } finally {
      setBusy(false);
    }
  }

  function submitCode(e: FormEvent) {
    e.preventDefault();
    if (isSixDigitCode(code) && !busy) run({ token: null, code });
  }

  return (
    <section className="ci-wrap" aria-labelledby="ci-title">
      <h2 id="ci-title" className="ci-title">REGISTRA LA PRESENZA</h2>

      {initialToken && !result?.ok && (
        <div className="ci-block">
          <p className="ci-text">Confermi di essere alla partita in corso?</p>
          <button type="button" className="ci-submit" disabled={busy} onClick={() => run({ token: initialToken, code: null })}>
            {busy ? 'VERIFICA…' : 'CONFERMA PRESENZA'}
          </button>
        </div>
      )}

      <form className="ci-block" onSubmit={submitCode} noValidate>
        <label className="ci-label" htmlFor="ci-code">Codice a 6 cifre (se non puoi usare il QR)</label>
        <input
          id="ci-code"
          className="ci-input"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
        />
        <button type="submit" className="ci-submit" disabled={!isSixDigitCode(code) || busy}>VERIFICA CODICE</button>
      </form>

      {result && (
        <p role={result.ok ? 'status' : 'alert'} className={result.ok ? 'ci-ok' : 'ci-error'}>{result.text}</p>
      )}

      <button type="button" className="ci-close is-close" onClick={onClose}>Chiudi</button>
    </section>
  );
}
