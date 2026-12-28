import type { SupabaseClient } from '@supabase/supabase-js';

function rows(data: unknown): Array<Record<string, unknown>> {
  return Array.isArray(data) ? (data as Array<Record<string, unknown>>) : [];
}

export type CallupStatus = 'called' | 'confirmed' | 'declined';

export interface CallupCandidate {
  playerId: string;
  name: string;
  number: number | null;
  role: string | null;
}

export interface CallupEntry {
  playerId: string;
  name: string;
  number: number | null;
  status: CallupStatus;
  respondedAt: string | null;
}

export interface MyCallup {
  matchId: string;
  kickoffAt: string;
  competition: string | null;
  venue: string | null;
  homeName: string;
  awayName: string;
  status: CallupStatus;
  respondedAt: string | null;
}

export interface Announcement {
  id: string;
  title: string;
  body: string;
  authorNickname: string | null;
  authorRole: 'captain' | 'coach' | 'admin';
  audience: 'team' | 'all';
  createdAt: string;
  canDelete: boolean;
}

// public.callup_roster() — capitano, coach, admin
export async function fetchCallupRoster(client: SupabaseClient): Promise<CallupCandidate[]> {
  const { data, error } = await client.rpc('callup_roster');
  if (error) throw new Error(error.message);
  return rows(data).map((r) => ({
    playerId: String(r.player_id),
    name: String(r.display_name),
    number: r.shirt_number === null || r.shirt_number === undefined ? null : Number(r.shirt_number),
    role: (r.role as string | null) ?? null,
  }));
}

// public.list_callups(p_match uuid)
export async function fetchCallups(client: SupabaseClient, matchId: string): Promise<CallupEntry[]> {
  const { data, error } = await client.rpc('list_callups', { p_match: matchId });
  if (error) throw new Error(error.message);
  return rows(data).map((r) => ({
    playerId: String(r.player_id),
    name: String(r.display_name),
    number: r.shirt_number === null || r.shirt_number === undefined ? null : Number(r.shirt_number),
    status: String(r.status) as CallupStatus,
    respondedAt: (r.responded_at as string | null) ?? null,
  }));
}

// public.set_callups(p_match uuid, p_players uuid[])
export async function setCallups(client: SupabaseClient, matchId: string, playerIds: string[]): Promise<void> {
  const { error } = await client.rpc('set_callups', { p_match: matchId, p_players: playerIds });
  if (error) throw new Error(error.message);
}

// public.my_callups()
export async function fetchMyCallups(client: SupabaseClient): Promise<MyCallup[]> {
  const { data, error } = await client.rpc('my_callups');
  if (error) throw new Error(error.message);
  return rows(data).map((r) => ({
    matchId: String(r.match_id),
    kickoffAt: String(r.kickoff_at),
    competition: (r.competition as string | null) ?? null,
    venue: (r.venue as string | null) ?? null,
    homeName: String(r.home_name),
    awayName: String(r.away_name),
    status: String(r.status) as CallupStatus,
    respondedAt: (r.responded_at as string | null) ?? null,
  }));
}

// public.respond_callup(p_match uuid, p_accept boolean)
export async function respondCallup(client: SupabaseClient, matchId: string, accept: boolean): Promise<void> {
  const { error } = await client.rpc('respond_callup', { p_match: matchId, p_accept: accept });
  if (error) throw new Error(error.message);
}

// public.list_announcements(p_limit integer)
export async function fetchAnnouncements(client: SupabaseClient, limit = 20): Promise<Announcement[]> {
  const { data, error } = await client.rpc('list_announcements', { p_limit: limit });
  if (error) throw new Error(error.message);
  return rows(data).map((r) => ({
    id: String(r.id),
    title: String(r.title),
    body: String(r.body),
    authorNickname: (r.author_nickname as string | null) ?? null,
    authorRole: String(r.author_role) as Announcement['authorRole'],
    audience: String(r.audience) as Announcement['audience'],
    createdAt: String(r.created_at),
    canDelete: Boolean(r.can_delete),
  }));
}

// public.post_announcement(p_title text, p_body text, p_audience text) -> uuid
export async function postAnnouncement(
  client: SupabaseClient, title: string, body: string, audience: 'team' | 'all',
): Promise<void> {
  const { error } = await client.rpc('post_announcement', { p_title: title.trim(), p_body: body.trim(), p_audience: audience });
  if (error) throw new Error(error.message);
}

// public.delete_announcement(p_id uuid)
export async function deleteAnnouncement(client: SupabaseClient, id: string): Promise<void> {
  const { error } = await client.rpc('delete_announcement', { p_id: id });
  if (error) throw new Error(error.message);
}
