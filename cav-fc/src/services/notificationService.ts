import type { SupabaseClient } from '@supabase/supabase-js';

export type NotificationKind = 'announcement' | 'callup' | 'match' | 'decision' | 'admin';

export interface AppNotification {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  createdAt: string;
  isRead: boolean;
}

export interface NotificationPreferences {
  inappAnnouncements: boolean;
  inappCallups: boolean;
  emailAnnouncements: boolean;
  emailCallups: boolean;
  emailDecisions: boolean;
}

type Raw = Record<string, unknown>;

export function toNotification(r: Raw): AppNotification {
  return {
    id: String(r.id),
    kind: String(r.kind) as NotificationKind,
    title: String(r.title),
    body: String(r.body ?? ''),
    createdAt: String(r.created_at),
    isRead: r.is_read === true,
  };
}

export function toPreferences(r: Raw | undefined): NotificationPreferences {
  // In assenza di dati valgono i default del database: avvisi in-app accesi, email spente.
  return {
    inappAnnouncements: r?.inapp_announcements !== false,
    inappCallups: r?.inapp_callups !== false,
    emailAnnouncements: r?.email_announcements === true,
    emailCallups: r?.email_callups === true,
    emailDecisions: r?.email_decisions === true,
  };
}

export async function fetchNotifications(client: SupabaseClient, limit = 30): Promise<AppNotification[]> {
  const { data, error } = await client.rpc('my_notifications', { p_limit: limit });
  if (error) throw new Error(error.message);
  return ((data ?? []) as Raw[]).map(toNotification);
}

export async function fetchUnreadCount(client: SupabaseClient): Promise<number> {
  const { data, error } = await client.rpc('unread_notifications');
  if (error) throw new Error(error.message);
  return Number(data ?? 0);
}

// ids = null segna tutte come lette
export async function markNotificationsRead(client: SupabaseClient, ids: string[] | null): Promise<void> {
  const { error } = await client.rpc('mark_notifications_read', { p_ids: ids });
  if (error) throw new Error(error.message);
}

export async function fetchPreferences(client: SupabaseClient): Promise<NotificationPreferences> {
  const { data, error } = await client.rpc('get_notification_preferences');
  if (error) throw new Error(error.message);
  return toPreferences(((data ?? []) as Raw[])[0]);
}

export async function savePreferences(
  client: SupabaseClient, p: NotificationPreferences, documentVersion: string,
): Promise<void> {
  const { error } = await client.rpc('set_notification_preferences', {
    p_inapp_announcements: p.inappAnnouncements,
    p_inapp_callups: p.inappCallups,
    p_email_announcements: p.emailAnnouncements,
    p_email_callups: p.emailCallups,
    p_email_decisions: p.emailDecisions,
    p_document_version: documentVersion,
  });
  if (error) throw new Error(error.message);
}
