import { useEffect, useState, type ReactNode } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchMyPlayerState, setPlayerIntent } from '../../services/playerService';
import { PlayerIntentPopup } from './PlayerIntentPopup';

// Mostra il popup di adesione finché la scelta non è stata fatta. Poi lascia passare l'app.
export function PlayerIntentGate({ client, children }: { client: SupabaseClient; children: ReactNode }) {
  const [undecided, setUndecided] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let active = true;
    setError(null);
    fetchMyPlayerState(client)
      .then((s) => { if (active) setUndecided(s.intent === 'undecided'); })
      .catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : 'Errore'); });
    return () => { active = false; };
  }, [client, tick]);

  if (error) return <main className="app-centered"><p role="alert">Impossibile verificare l’adesione: {error}</p></main>;
  if (undecided === null) return <main className="app-centered"><p role="status">Caricamento…</p></main>;
  if (undecided) {
    return (
      <PlayerIntentPopup
        onAnswer={async (intent) => {
          await setPlayerIntent(client, intent);
          setTick((n) => n + 1);
        }}
      />
    );
  }
  return <>{children}</>;
}
