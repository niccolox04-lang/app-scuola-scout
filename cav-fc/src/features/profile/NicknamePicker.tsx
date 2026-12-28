import { useState, type FormEvent } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { setNickname } from '../../services/gameService';
import { isValidNickname } from './nickname';
import './profile.css';

export function NicknamePicker({ client, onDone }: { client: SupabaseClient; onDone: () => void }) {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const valid = isValidNickname(value);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    try {
      await setNickname(client, value.trim());
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Salvataggio non riuscito.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="np-wrap">
      <h1 className="np-title">SCEGLI IL TUO NICKNAME</h1>
      <p className="np-sub">
        È il nome con cui comparirai in classifica. Non usare il tuo cognome: il nickname è pubblico,
        il tuo nome no. Potrai cambiarlo solo tramite la segreteria.
      </p>
      <form className="np-form" onSubmit={submit} noValidate>
        <label className="np-label" htmlFor="nickname">Nickname</label>
        <input
          id="nickname"
          className="np-input"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={20}
          aria-describedby="nickname-hint"
        />
        <p id="nickname-hint" className="np-hint">
          Da 3 a 20 caratteri: lettere, numeri o trattino basso.
        </p>
        {error && <p className="np-error" role="alert">{error}</p>}
        <button className="np-submit" type="submit" disabled={!valid || busy}>
          {busy ? 'SALVATAGGIO…' : 'CONFERMA'}
        </button>
      </form>
    </main>
  );
}
