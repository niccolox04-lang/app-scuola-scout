import type { SupabaseClient } from '@supabase/supabase-js';

export interface Overview {
  usersTotal: number;
  active7d: number;
  predictionsTotal: number;
  attendancesTotal: number;
  matchesFinished: number;
  openReports: number;
}

export async function fetchOverview(client: SupabaseClient): Promise<Overview> {
  const { data, error } = await client.rpc('admin_overview');
  if (error) throw new Error(error.message);
  const r = (Array.isArray(data) ? data[0] : data) as Record<string, number | string> | undefined;
  if (!r) throw new Error('Panoramica non disponibile');
  return {
    usersTotal: Number(r.users_total),
    active7d: Number(r.active_7d),
    predictionsTotal: Number(r.predictions_total),
    attendancesTotal: Number(r.attendances_total),
    matchesFinished: Number(r.matches_finished),
    openReports: Number(r.open_reports),
  };
}

export interface AdminUser {
  id: string;
  nickname: string | null;
  classLabel: string | null;
  status: 'active' | 'suspended' | string;
  roles: string[];
  createdAt: string;
  lastSeenAt: string | null;
}

export async function listUsers(client: SupabaseClient, search: string, offset: number): Promise<AdminUser[]> {
  const { data, error } = await client.rpc('admin_list_users', {
    p_search: search, p_limit: 20, p_offset: offset,
  });
  if (error) throw new Error(error.message);
  return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
    id: String(r.user_id),
    nickname: (r.nickname as string | null) ?? null,
    classLabel: r.class_year && r.class_section ? `${String(r.class_year)}${String(r.class_section)}` : null,
    status: String(r.account_status),
    roles: Array.isArray(r.roles) ? r.roles.map(String) : [],
    createdAt: String(r.created_at),
    lastSeenAt: (r.last_seen_at as string | null) ?? null,
  }));
}

export async function setUserStatus(
  client: SupabaseClient, userId: string, status: 'active' | 'suspended', reason: string,
): Promise<void> {
  const { error } = await client.rpc('admin_set_status', { p_user: userId, p_status: status, p_reason: reason.trim() });
  if (error) throw new Error(error.message);
}

export async function setUserRole(
  client: SupabaseClient, userId: string, role: 'coach' | 'captain' | 'admin', grant: boolean,
): Promise<void> {
  const { error } = await client.rpc('admin_set_role', { p_user: userId, p_role: role, p_grant: grant });
  if (error) throw new Error(error.message);
}

export interface PointRule { code: string; points: number; description: string }

export async function listPointRules(client: SupabaseClient): Promise<PointRule[]> {
  const { data, error } = await client.rpc('admin_list_point_rules');
  if (error) throw new Error(error.message);
  return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
    code: String(r.code), points: Number(r.points), description: String(r.description),
  }));
}

export async function setPointRule(client: SupabaseClient, code: string, points: number): Promise<void> {
  const { error } = await client.rpc('admin_set_point_rule', { p_code: code, p_points: points });
  if (error) throw new Error(error.message);
}

export interface Report {
  id: string;
  targetType: string;
  targetId: string;
  reason: string;
  status: string;
  createdAt: string;
}

export async function listReports(client: SupabaseClient, status: string): Promise<Report[]> {
  const { data, error } = await client.rpc('admin_list_reports', { p_status: status });
  if (error) throw new Error(error.message);
  return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
    id: String(r.id),
    targetType: String(r.target_type),
    targetId: String(r.target_id),
    reason: String(r.reason),
    status: String(r.status),
    createdAt: String(r.created_at),
  }));
}

export async function setReportStatus(
  client: SupabaseClient, id: string, status: 'reviewed' | 'dismissed' | 'actioned',
): Promise<void> {
  const { error } = await client.rpc('admin_set_report_status', { p_id: id, p_status: status });
  if (error) throw new Error(error.message);
}

export interface AuditRow {
  occurredAt: string;
  action: string;
  entityType: string;
  entityId: string | null;
  actorNickname: string | null;
}

export async function listAudit(client: SupabaseClient, offset: number): Promise<AuditRow[]> {
  const { data, error } = await client.rpc('admin_audit_log', { p_limit: 50, p_offset: offset });
  if (error) throw new Error(error.message);
  return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
    occurredAt: String(r.occurred_at),
    action: String(r.action),
    entityType: String(r.entity_type),
    entityId: (r.entity_id as string | null) ?? null,
    actorNickname: (r.actor_nickname as string | null) ?? null,
  }));
}

export interface PublicationRow {
  playerId: string;
  name: string;
  number: number | null;
  isLinked: boolean;
  publicationAllowed: boolean;
  isPublished: boolean;
}

// public.admin_list_publication() — solo admin con verifica a due fattori
export async function listPublication(client: SupabaseClient): Promise<PublicationRow[]> {
  const { data, error } = await client.rpc('admin_list_publication');
  if (error) throw new Error(error.message);
  return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
    playerId: String(r.player_id),
    name: String(r.display_name),
    number: r.shirt_number === null || r.shirt_number === undefined ? null : Number(r.shirt_number),
    isLinked: Boolean(r.is_linked),
    publicationAllowed: Boolean(r.publication_allowed),
    isPublished: Boolean(r.is_published),
  }));
}

// public.admin_set_publication_allowed(p_player uuid, p_allowed boolean, p_note text)
export async function setPublicationAllowed(
  client: SupabaseClient, playerId: string, allowed: boolean, note: string,
): Promise<void> {
  const { error } = await client.rpc('admin_set_publication_allowed', {
    p_player: playerId, p_allowed: allowed, p_note: note.trim(),
  });
  if (error) throw new Error(error.message);
}
