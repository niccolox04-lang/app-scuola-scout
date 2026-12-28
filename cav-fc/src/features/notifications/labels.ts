import type { NotificationKind } from '../../services/notificationService';

export const KIND_LABEL: Record<NotificationKind, string> = {
  announcement: 'Comunicazione',
  callup: 'Convocazione',
  match: 'Partita',
  decision: 'Il tuo account',
  admin: 'Amministrazione',
};

export const CONSENT_LABEL: Record<string, string> = {
  publication: 'Pubblicazione del profilo giocatore',
  photo: 'Fotografia',
  email_announcements: 'Email per le comunicazioni',
  email_callups: 'Email per convocazioni e partite',
  email_decisions: 'Email sulle decisioni che ti riguardano',
};

export function badgeText(unread: number): string | null {
  if (unread <= 0) return null;
  return unread > 99 ? '99+' : String(unread);
}
