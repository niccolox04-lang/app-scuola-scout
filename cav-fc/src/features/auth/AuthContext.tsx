import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session, SupabaseClient } from '@supabase/supabase-js';
import { fetchMyProfile, type Profile } from '../../services/profileService';

export type ProfileState =
  | { status: 'loading' }
  | { status: 'ready'; profile: Profile }
  | { status: 'missing' }
  | { status: 'error'; message: string };

interface AuthValue {
  loading: boolean;
  session: Session | null;
  profileState: ProfileState;
  recovery: boolean;
  reloadProfile: () => Promise<void>;
  endRecovery: () => void;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ client, children }: { client: SupabaseClient; children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [profileState, setProfileState] = useState<ProfileState>({ status: 'loading' });
  const [recovery, setRecovery] = useState(false);

  async function loadProfile() {
    setProfileState({ status: 'loading' });
    try {
      const profile = await fetchMyProfile(client);
      setProfileState(profile ? { status: 'ready', profile } : { status: 'missing' });
    } catch (err) {
      setProfileState({
        status: 'error',
        message: err instanceof Error ? err.message : 'Errore sconosciuto',
      });
    }
  }

  useEffect(() => {
    let active = true;

    client.auth.getSession().then(async ({ data }) => {
      if (!active) return;
      setSession(data.session);
      if (data.session) await loadProfile();
      if (active) setLoading(false);
    });

    const { data: sub } = client.auth.onAuthStateChange(async (event, next) => {
      if (!active) return;
      setSession(next);
      if (event === 'PASSWORD_RECOVERY') setRecovery(true);
      if (next) {
        await loadProfile();
      } else {
        setProfileState({ status: 'loading' });
      }
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
    // Il client è stabile per tutta la vita dell'app
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client]);

  return (
    <AuthContext.Provider
      value={{
        loading,
        session,
        profileState,
        recovery,
        reloadProfile: loadProfile,
        endRecovery: () => setRecovery(false),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth va usato dentro AuthProvider');
  return value;
}
