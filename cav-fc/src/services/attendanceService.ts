import type { SupabaseClient } from '@supabase/supabase-js';

export interface AttendanceRow {
  userId: string;
  nickname: string | null;
  verifiedAt: string;
  method: string;
  voided: boolean;
  voidReason: string | null;
}

// Solo staff (football.match_attendance_list). Nessuna email nei dati restituiti.
export async function fetchAttendance(client: SupabaseClient, matchId: string): Promise<AttendanceRow[]> {
  const { data, error } = await client.rpc('match_attendance_list', { p_match: matchId });
  if (error) throw new Error(error.message);
  return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
    userId: String(r.user_id),
    nickname: (r.nickname as string | null) ?? null,
    verifiedAt: String(r.verified_at),
    method: String(r.method),
    voided: Boolean(r.voided),
    voidReason: (r.void_reason as string | null) ?? null,
  }));
}
