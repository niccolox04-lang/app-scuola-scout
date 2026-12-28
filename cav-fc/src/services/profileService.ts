import type { SupabaseClient } from '@supabase/supabase-js';
import {
  isClassSection,
  isClassYear,
  type ClassSection,
  type ClassYear,
} from '../features/auth/classValidation';

export interface Profile {
  nickname: string | null;
  classYear: ClassYear | null;
  classSection: ClassSection | null;
  isActive: boolean;
  deletionPending?: boolean;
}

// Chiama public.my_profile (migrazione 0007). Restituisce null se il profilo manca.
export async function fetchMyProfile(client: SupabaseClient): Promise<Profile | null> {
  const { data, error } = await client.rpc('my_profile').maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;

  const row = data as {
    nickname: string | null;
    class_year: number | null;
    class_section: string | null;
    account_status: string;
  };

  return {
    nickname: row.nickname,
    classYear: isClassYear(row.class_year) ? row.class_year : null,
    classSection: isClassSection(row.class_section) ? row.class_section : null,
    isActive: row.account_status === 'active',
    deletionPending: row.account_status === 'deleted_pending',
  };
}

// Chiama public.set_my_class (migrazione 0006). Gli errori arrivano dal database.
export async function setMyClass(
  client: SupabaseClient,
  year: ClassYear,
  section: ClassSection,
): Promise<void> {
  const { error } = await client.rpc('set_my_class', { p_year: year, p_section: section });
  if (error) throw new Error(error.message);
}

// Aggiorna l'ultimo accesso dell'utente corrente (public.touch_last_seen, migrazione 0011).
export async function touchLastSeen(client: SupabaseClient): Promise<void> {
  const { error } = await client.rpc('touch_last_seen');
  if (error) throw new Error(error.message);
}
