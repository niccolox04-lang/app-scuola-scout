import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { go } from './rotta.ts';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export const configured = Boolean(url && key);
export const isLocal = import.meta.env.VITE_LOCALE === '1';
export const supabase: SupabaseClient = createClient(url || 'http://localhost', key || 'manca', {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'cav-scacchi' },
});

/** Errore con un testo già adatto a chi usa l'app. */
export class AppError extends Error { name = 'AppError'; }

export async function rpc<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error, status } = await supabase.rpc(name, args);
  if (error) {
    if (error.code === 'P0001' || error.code === '42501') throw new AppError(error.message.startsWith('permission') ? 'Accedi di nuovo per continuare.' : error.message);
    if (status === 401) { await supabase.auth.signOut({ scope: 'local' }); go('/accedi', true); throw new AppError('La sessione è scaduta. Accedi di nuovo.'); }
    throw new AppError('Non riesco a collegarmi. Controlla la connessione e riprova.');
  }
  return data as T;
}

export async function invoke<T>(name: string, body: unknown): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body: body as Record<string, unknown> });
  if (error) {
    const msg = await (error as { context?: Response }).context?.json?.().then((j: { error?: string }) => j.error).catch(() => undefined);
    throw new AppError(msg ?? 'Non riesco a collegarmi. Controlla la connessione e riprova.');
  }
  return data as T;
}
