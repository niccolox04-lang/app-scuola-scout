import { useState } from 'react';
import '../auth/ClassPickerModal.css';

// Popup di adesione: compare una sola volta, finché l'utente non ha scelto.
// Nessuna chiusura senza risposta; la risposta "tifoso" non limita nessuna funzione.
export function PlayerIntentPopup({ onAnswer }: { onAnswer: (intent: 'player' | 'fan') => Promise<void> }) {
  const [busy, setBusy] = useState<null | 'player' | 'fan'>(null);
  const [error, setError] = useState<string | null>(null);

  async function answer(intent: 'player' | 'fan') {
    setBusy(intent);
    setError(null);
    try {
      await onAnswer(intent);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Operazione non riuscita');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="cp-backdrop">
      <div className="cp-modal" role="dialog" aria-modal="true" aria-labelledby="pi-title" aria-describedby="pi-text">
        <h2 id="pi-title" className="cp-title">FAI PARTE DELLA SQUADRA DEL CAV?</h2>
        <p id="pi-text" className="cp-sub">
          Sei un giocatore della squadra del Cavour? Puoi richiedere l’accesso al tuo profilo personale,
          gestire le tue informazioni sportive e decidere se comparire nella rosa pubblica di CAV-FC.
        </p>
        <div className="pi-choices">
          <button type="button" className="cp-submit" disabled={busy !== null} onClick={() => answer('player')}>
            {busy === 'player' ? 'INVIO…' : 'SÌ, SONO UN GIOCATORE'}
          </button>
          <button type="button" className="pi-secondary" disabled={busy !== null} onClick={() => answer('fan')}>
            {busy === 'fan' ? 'INVIO…' : 'NO, SONO UN TIFOSO'}
          </button>
        </div>
        {error && <p role="alert" className="cp-error">{error}</p>}
      </div>
    </div>
  );
}
