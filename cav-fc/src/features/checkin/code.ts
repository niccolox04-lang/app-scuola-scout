export function isSixDigitCode(value: string): boolean {
  return /^\d{6}$/.test(value);
}
