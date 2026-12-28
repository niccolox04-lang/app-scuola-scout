import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchMyPlayerState, setPlayerIntent, withdrawParticipation, type PlayerState } from '../../services/playerService';
import { MyPlayerProfile } from './MyPlayerProfile';
import './player.css';

// Area giocatore: stato della richiesta, poi editor del profilo se la richiesta è stata approvata.
export function PlayerArea({ client }: { client: SupabaseClient }) {
  const [state, setState] = useState<PlayerState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    setError(null);
    fetchMyPlayerState(client)
      .then((s) => { if (active) setState(s); })
      .catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : 'Errore'); });
    return () => { active = false; };
  }, [client, tick]);

  async function act(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      setTick((n) => n + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Operazione non riuscita');
    } finally {
      setBusy(false);
    }
  }

  if (error && !state) return <p role="alert" className="ml-error">{error}</p>;
  if (!state) return <div className="ml-skeleton" aria-busy="true" aria-label="Caricamento area giocatore" />;

  if (state.linked) {
    return (
      <section className="pa-wrap" aria-labelledby="pa-title">
        <h1 id="pa-title" className="tm-title">IL MIO PROFILO GIOCATORE</h1>
        <MyPlayerProfile client={client} onWithdrawn={() => setTick((n) => n + 1)} />
      </section>
    );
  }

  if (state.claimStatus === 'pending') {
    return (
      <section className="pa-wrap" aria-labelledby="pa-title">
        <h1 id="pa-title" className="tm-title">RICHIESTA IN ATTESA</h1>
        <p className="pa-text">
          Abbiamo registrato la tua richiesta di riconoscimento. La squadra verificherà la tua identità sportiva:
          l’approvazione ti darà accesso al tuo profilo, ma non pubblicherà nulla senza una tua scelta.
        </p>
        <button type="button" className="sp-close is-danger" disabled={busy}
          onClick={() => act(() => withdrawParticipation(client))}>
          RITIRA LA RICHIESTA
        </button>
      </section>
    );
  }

  const rejected = state.claimStatus === 'rejected';
  return (
    <section className="pa-wrap" aria-labelledby="pa-title">
      <h1 id="pa-title" className="tm-title">{rejected ? 'RICHIESTA NON APPROVATA' : 'SEI UN GIOCATORE?'}</h1>
      {rejected && state.claimNote && <p className="pa-text">Motivazione: {state.claimNote}</p>}
      <p className="pa-text">
        {rejected
          ? 'Puoi inviare una nuova richiesta se la situazione è cambiata.'
          : 'Se fai parte della squadra del Cavour, puoi richiedere il riconoscimento per gestire il tuo profilo personale.'}
      </p>
      <button type="button" className="sp-submit" disabled={busy}
        onClick={() => act(() => setPlayerIntent(client, 'player'))}>
        RICHIEDI IL RICONOSCIMENTO
      </button>
      {error && <p role="alert" className="ml-error">{error}</p>}
    </section>
  );
}
