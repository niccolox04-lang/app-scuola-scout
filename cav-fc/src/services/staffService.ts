import type { SupabaseClient } from '@supabase/supabase-js';

export async function fetchMyRoles(client: SupabaseClient): Promise<string[]> {
  const { data, error } = await client.rpc('my_roles');
  if (error) throw new Error(error.message);
  return Array.isArray(data) ? data.map(String) : [];
}

export interface CheckinToken {
  token: string;
  code: string;
  expiresAt: string;
}

export async function issueCheckin(client: SupabaseClient, matchId: string): Promise<CheckinToken> {
  const { data, error } = await client.rpc('issue_checkin', { p_match: matchId });
  if (error) throw new Error(error.message);
  const row = (Array.isArray(data) ? data[0] : data) as
    | { out_token: string; out_code: string; out_expires_at: string }
    | undefined;
  if (!row) throw new Error('Nessun token generato');
  return { token: row.out_token, code: row.out_code, expiresAt: row.out_expires_at };
}

export async function checkIn(
  client: SupabaseClient,
  input: { token: string | null; code: string | null },
): Promise<void> {
  const { error } = await client.rpc('check_in', { p_token: input.token, p_code: input.code });
  if (error) throw new Error(error.message);
}

export async function voidAttendance(
  client: SupabaseClient,
  matchId: string,
  userId: string,
  reason: string,
): Promise<void> {
  const { error } = await client.rpc('void_attendance', {
    p_match: matchId,
    p_user: userId,
    p_reason: reason,
  });
  if (error) throw new Error(error.message);
}
