import type { SupabaseClient } from '@supabase/supabase-js';

export type RequestableRole = 'captain' | 'coach';
export type RequestStatus = 'pending' | 'approved' | 'rejected' | 'withdrawn' | 'revoked';

export interface MyRoleRequest {
  id: string;
  role: RequestableRole;
  status: RequestStatus;
  motivation: string;
  requestedAt: string;
  decidedAt: string | null;
  decisionNote: string | null;
}

export interface AdminRoleRequest extends MyRoleRequest {
  userId: string;
  nickname: string | null;
  classLabel: string | null;
  isPlayer: boolean;
}

function rows(data: unknown): Array<Record<string, unknown>> {
  return Array.isArray(data) ? (data as Array<Record<string, unknown>>) : [];
}

function mapRequest(r: Record<string, unknown>): MyRoleRequest {
  return {
    id: String(r.id),
    role: String(r.role) as RequestableRole,
    status: String(r.status) as RequestStatus,
    motivation: String(r.motivation),
    requestedAt: String(r.requested_at),
    decidedAt: (r.decided_at as string | null) ?? null,
    decisionNote: (r.decision_note as string | null) ?? null,
  };
}

// public.request_role(p_role text, p_motivation text) -> uuid
export async function requestRole(client: SupabaseClient, role: RequestableRole, motivation: string): Promise<string> {
  const { data, error } = await client.rpc('request_role', { p_role: role, p_motivation: motivation.trim() });
  if (error) throw new Error(error.message);
  return String(data);
}

// public.withdraw_role_request(p_request uuid)
export async function withdrawRoleRequest(client: SupabaseClient, requestId: string): Promise<void> {
  const { error } = await client.rpc('withdraw_role_request', { p_request: requestId });
  if (error) throw new Error(error.message);
}

// public.my_role_requests()
export async function fetchMyRoleRequests(client: SupabaseClient): Promise<MyRoleRequest[]> {
  const { data, error } = await client.rpc('my_role_requests');
  if (error) throw new Error(error.message);
  return rows(data).map(mapRequest);
}

// public.admin_list_role_requests(p_status text) — solo admin con verifica a due fattori
export async function adminListRoleRequests(client: SupabaseClient, status: RequestStatus): Promise<AdminRoleRequest[]> {
  const { data, error } = await client.rpc('admin_list_role_requests', { p_status: status });
  if (error) throw new Error(error.message);
  return rows(data).map((r) => ({
    ...mapRequest(r),
    userId: String(r.user_id),
    nickname: (r.nickname as string | null) ?? null,
    classLabel: r.class_year && r.class_section ? `${String(r.class_year)}${String(r.class_section)}` : null,
    isPlayer: Boolean(r.is_player),
  }));
}

// public.admin_decide_role_request(p_request uuid, p_approve boolean, p_note text)
export async function adminDecideRoleRequest(
  client: SupabaseClient, requestId: string, approve: boolean, note: string,
): Promise<void> {
  const { error } = await client.rpc('admin_decide_role_request', {
    p_request: requestId, p_approve: approve, p_note: note.trim(),
  });
  if (error) throw new Error(error.message);
}
