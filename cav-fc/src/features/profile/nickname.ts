// Specchio della regola nel database (core.set_my_nickname). Solo per il feedback immediato.
export const NICKNAME_PATTERN = /^[A-Za-z0-9_]{3,20}$/;

export function isValidNickname(value: string): boolean {
  return NICKNAME_PATTERN.test(value.trim());
}
