import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { cancelAccountDeletion, fetchMyDeletionRequest } from '../../services/accountService';
import * as authService from '../../services/authService';
import { formatKickoff } from '../../lib/format';
import './account.css';

export function DeletionPendingScreen({ client, onCancelled }: { client: SupabaseClient; onCancelled: () => void }) {
  const [since, setSince] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchMyDeletionRequest(client).then(setSince).catch(() => setSince(null));
  }, [client]);

  async function cancel() {
    setBusy(true);
    setError(null);
    try {
      await cancelAccountDeletion(client);
      onCancelled();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Annullamento non riuscito');
      setBusy(false);
    }
  }

  return (
    <section className="sp-wrap" aria-labelledby="dp-title">
      <h1 id="dp-title" className="sp-title">Eliminazione richiesta</h1>
      <p className="acc-note">
        {since ? `Richiesta inviata ${formatKickoff(since)}. ` : ''}
        Il tuo profilo non è visibile agli altri. Un amministratore completerà l’eliminazione definitiva.
      </p>
      <p className="acc-note">
        Se annulli, l’account torna attivo. Pubblicazione del profilo e fotografia restano disattivate finché non le autorizzi di nuovo.
      </p>
      <button type="button" className="sp-submit" disabled={busy} onClick={cancel}>ANNULLA LA RICHIESTA</button>
      <button type="button" className="sp-close" disabled={busy} onClick={() => authService.signOut(client)}>Esci</button>
      {error && <p role="alert" className="sp-error">{error}</p>}
    </section>
  );
}
