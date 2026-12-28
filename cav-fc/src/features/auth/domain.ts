// Dominio istituzionale (decisione D-001). Specchio del controllo nel database
// (security.is_institutional_email): il client non è la barriera, serve solo per il feedback.
export const INSTITUTIONAL_DOMAIN = 'lcavour.it';

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isInstitutionalEmail(raw: string): boolean {
  const email = normalizeEmail(raw);
  if (/\s/.test(email)) return false;
  const parts = email.split('@');
  if (parts.length !== 2) return false;
  const [local, domain] = parts;
  return local.length > 0 && domain === INSTITUTIONAL_DOMAIN;
}
