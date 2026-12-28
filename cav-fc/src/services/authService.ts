import type { SupabaseClient } from '@supabase/supabase-js';
import { isInstitutionalEmail, normalizeEmail } from '../features/auth/domain';

// Versioni dei documenti accettati alla registrazione (da aggiornare quando cambiano i testi)
export const CONSENT_VERSIONS = {
  privacy: '2026-12-06-v1',
  terms: '2026-11-30-v1',
} as const;

export class AuthError extends Error {}

const ALREADY_REGISTERED = /already (been )?registered|already exists/i;

export async function signIn(client: SupabaseClient, email: string, password: string): Promise<void> {
  const { error } = await client.auth.signInWithPassword({
    email: normalizeEmail(email),
    password,
  });
  if (error) {
    if (/email not confirmed/i.test(error.message)) {
      throw new AuthError('Conferma prima il tuo indirizzo: controlla la posta, anche la cartella Spam.');
    }
    // Messaggio volutamente generico: non rivela se l'email esiste (D-007)
    throw new AuthError('Email o password non corrette.');
  }
}

// Registrazione. Se l'indirizzo esiste già restituisce comunque successo,
// così la risposta non rivela quali email sono registrate (D-007).
export async function signUp(client: SupabaseClient, email: string, password: string): Promise<void> {
  const normalized = normalizeEmail(email);
  if (!isInstitutionalEmail(normalized)) {
    throw new AuthError('Per registrarti usa il tuo indirizzo istituzionale @lcavour.it.');
  }

  const { error } = await client.auth.signUp({
    email: normalized,
    password,
    options: {
      emailRedirectTo: window.location.origin,
      data: {
        privacy_policy_version: CONSENT_VERSIONS.privacy,
        terms_version: CONSENT_VERSIONS.terms,
      },
    },
  });

  if (!error || ALREADY_REGISTERED.test(error.message)) return;
  if (/istituzionale|@lcavour\.it/i.test(error.message)) {
    throw new AuthError('Per registrarti usa il tuo indirizzo istituzionale @lcavour.it.');
  }
  if (/password/i.test(error.message)) {
    throw new AuthError(error.message);
  }
  throw new AuthError('Registrazione non riuscita. Riprova tra qualche minuto.');
}

export async function resendConfirmation(client: SupabaseClient, email: string): Promise<void> {
  // Il limite di frequenza è applicato anche dal provider; la UI mostra comunque un cooldown.
  await client.auth.resend({ type: 'signup', email: normalizeEmail(email) });
}

// Risposta sempre generica. Gli errori del provider non vengono mostrati
// per non rivelare l'esistenza di un account.
export async function requestPasswordReset(client: SupabaseClient, email: string): Promise<void> {
  await client.auth.resetPasswordForEmail(normalizeEmail(email), {
    redirectTo: window.location.origin,
  });
}

export async function updatePassword(client: SupabaseClient, password: string): Promise<void> {
  const { error } = await client.auth.updateUser({ password });
  if (error) throw new AuthError(error.message);
}

export async function signOut(client: SupabaseClient): Promise<void> {
  await client.auth.signOut();
}
