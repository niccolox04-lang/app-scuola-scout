import type { SupabaseClient } from '@supabase/supabase-js';

export async function fetchMyPoints(client: SupabaseClient): Promise<number> {
  const { data, error } = await client.rpc('my_points');
  if (error) throw new Error(error.message);
  return Number(data ?? 0);
}

// Restituisce null se l'utente non ha ancora punti (quindi non è in classifica).
export async function fetchMyRank(client: SupabaseClient): Promise<number | null> {
  const { data, error } = await client.rpc('my_rank');
  if (error) throw new Error(error.message);
  return data === null || data === undefined ? null : Number(data);
}

export async function setNickname(client: SupabaseClient, nickname: string): Promise<void> {
  const { error } = await client.rpc('set_my_nickname', { p_nickname: nickname });
  if (error) throw new Error(error.message);
}

export interface LeaderRow {
  pos: number;
  nickname: string;
  classLabel: string;
  points: number;
}

export async function fetchLeaderboard(client: SupabaseClient, limit = 50): Promise<LeaderRow[]> {
  const { data, error } = await client.rpc('leaderboard', { p_limit: limit });
  if (error) throw new Error(error.message);
  return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
    pos: Number(r.pos),
    nickname: String(r.nickname),
    classLabel: `${String(r.class_year)}${String(r.class_section)}`,
    points: Number(r.points),
  }));
}
