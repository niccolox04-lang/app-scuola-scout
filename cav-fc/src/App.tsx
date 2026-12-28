import { useState, type ReactNode } from 'react';
import { supabase } from './lib/supabase';
import { AuthProvider, useAuth } from './features/auth/AuthContext';
import { AuthScreen, NewPasswordForm } from './features/auth/AuthScreen';
import { ClassPickerModal } from './features/auth/ClassPickerModal';
import { DemoScreen } from './features/demo/DemoScreen';
import { NicknamePicker } from './features/profile/NicknamePicker';
import { Dashboard } from './features/dashboard/Dashboard';
import { PlayerIntentGate } from './features/player/PlayerIntentGate';
import { DeletionPendingScreen } from './features/account/DeletionPendingScreen';
import { setMyClass } from './services/profileService';
import * as authService from './services/authService';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { ClassSection, ClassYear } from './features/auth/classValidation';
import './styles/app.css';

// Il token QR (?t=) viene letto una sola volta all'avvio e rimosso dalla barra degli indirizzi,
// così non resta nella cronologia del browser. Il token scade comunque dopo 90 secondi.
const CHECKIN_TOKEN: string | null = (() => {
  const t = new URLSearchParams(window.location.search).get('t');
  if (t !== null) window.history.replaceState({}, '', window.location.pathname);
  return t;
})();

export default function App() {
  if (!supabase) return <DemoScreen />;
  return (
    <AuthProvider client={supabase}>
      <Gate client={supabase} initialToken={CHECKIN_TOKEN} />
    </AuthProvider>
  );
}

// Decide cosa mostrare in base a sessione, profilo e classe (sezione 6.4).
function Gate({ client, initialToken }: { client: SupabaseClient; initialToken: string | null }) {
  const { loading, session, profileState, recovery, reloadProfile, endRecovery } = useAuth();
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (loading) return <Centered>Caricamento…</Centered>;
  if (recovery) return <NewPasswordForm client={client} onDone={endRecovery} />;
  if (!session) return <AuthScreen client={client} />;

  if (profileState.status === 'loading') return <Centered>Caricamento profilo…</Centered>;
  if (profileState.status === 'missing') {
    return <Centered>Profilo non trovato. Contatta la segreteria o riprova più tardi.</Centered>;
  }
  if (profileState.status === 'error') {
    return (
      <Centered>
        <p role="alert">Impossibile caricare il profilo: {profileState.message}</p>
        <button type="button" className="app-demo-btn" onClick={reloadProfile}>Riprova</button>
      </Centered>
    );
  }

  const { profile } = profileState;
  if (profile.deletionPending) {
    return <Centered><DeletionPendingScreen client={client} onCancelled={reloadProfile} /></Centered>;
  }
  if (!profile.isActive) {
    return (
      <Centered>
        <p>Il tuo account non è attivo. Contatta la segreteria.</p>
        <SignOutButton client={client} />
      </Centered>
    );
  }

  if (profile.classYear === null || profile.classSection === null) {
    return (
      <ClassPickerModal
        busy={saving}
        error={saveError}
        onSave={async (y: ClassYear, s: ClassSection) => {
          setSaving(true);
          setSaveError(null);
          try {
            await setMyClass(client, y, s);
            await reloadProfile();
          } catch (err) {
            setSaveError(err instanceof Error ? err.message : 'Salvataggio non riuscito.');
          } finally {
            setSaving(false);
          }
        }}
      />
    );
  }

  if (!profile.nickname) {
    return <NicknamePicker client={client} onDone={reloadProfile} />;
  }

  return (
    <PlayerIntentGate client={client}>
      <Dashboard client={client} profile={profile} initialToken={initialToken} onProfileChanged={reloadProfile} />
    </PlayerIntentGate>
  );
}

function SignOutButton({ client }: { client: SupabaseClient }) {
  return (
    <button type="button" className="app-demo-btn" onClick={() => authService.signOut(client)}>
      Esci
    </button>
  );
}

function Centered({ children }: { children: ReactNode }) {
  return <main className="app-centered">{children}</main>;
}
