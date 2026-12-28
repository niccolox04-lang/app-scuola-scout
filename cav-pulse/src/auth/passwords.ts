/**
 * Regole per le password (indicazioni NIST SP 800-63B): lunghezza minima, nessuna regola di composizione
 * artificiale, rifiuto di password note o legate all'indirizzo email. Il controllo vero va ripetuto lato server.
 */
export const PASSWORD_MIN = 12;
export const PASSWORD_MAX = 128;

const COMMON = new Set([
  "password", "password1", "password123", "123456789012", "qwertyuiop12", "iloveyou1234", "letmein12345", "admin1234567", "welcome12345", "passwordpassword",
  "cavourcavour", "liceocavour", "liceocavour1", "cavour123456", "torino123456", "studente1234", "studente12345", "abcdefghijkl", "abc123abc123", "111111111111",
  "000000000000", "123123123123", "qwertyqwerty", "asdfghjkl123", "asdfasdfasdf", "ciaociaociao", "ciao12345678", "mamma1234567", "juventus1234", "forzatorino12",
]);

export interface PasswordReport { ok: boolean; score: 0 | 1 | 2 | 3 | 4; problems: string[]; checks: { label: string; ok: boolean }[] }

export function checkPassword(pw: string, ctx: { email?: string } = {}): PasswordReport {
  const problems: string[] = [];
  const lower = pw.toLowerCase();
  const local = (ctx.email ?? "").split("@")[0].toLowerCase();
  const longEnough = pw.length >= PASSWORD_MIN;
  const notTooLong = pw.length <= PASSWORD_MAX;
  const notCommon = !COMMON.has(lower.replace(/\s/g, ""));
  const notEmail = !(local.length >= 4 && lower.includes(local));
  const varied = new Set(pw).size >= 6;
  const noSequence = !/^(.)\1+$/.test(pw) && !/(0123|1234|2345|3456|4567|5678|6789|abcd|bcde|cdef|qwer|wert|erty)/i.test(pw.slice(0, 8)) || pw.length >= 20;
  if (!longEnough) problems.push(`Usa almeno ${PASSWORD_MIN} caratteri.`);
  if (!notTooLong) problems.push(`Al massimo ${PASSWORD_MAX} caratteri.`);
  if (longEnough && !notCommon) problems.push("Questa password è troppo comune.");
  if (longEnough && !notEmail) problems.push("Non usare parti del tuo indirizzo email.");
  if (longEnough && !varied) problems.push("Usa caratteri più vari.");
  if (longEnough && varied && !noSequence) problems.push("Evita sequenze ovvie come 1234 o abcd.");
  const ok = problems.length === 0;
  const classes = [/[a-zà-ÿ]/, /[A-ZÀ-Ý]/, /\d/, /[^\wà-ÿÀ-Ý]/].filter((r) => r.test(pw)).length;
  let score: 0 | 1 | 2 | 3 | 4 = 0;
  if (ok) score = pw.length >= 20 ? 4 : pw.length >= 16 || (pw.length >= 14 && classes >= 3) ? 3 : classes >= 3 ? 2 : 1;
  return { ok, score, problems, checks: [
    { label: `Almeno ${PASSWORD_MIN} caratteri`, ok: longEnough }, { label: "Non è una password comune", ok: longEnough && notCommon },
    { label: "Non contiene parti dell'email", ok: longEnough && notEmail }, { label: "Caratteri sufficientemente vari", ok: longEnough && varied },
  ] };
}

export const STRENGTH_LABEL = ["Troppo debole", "Accettabile", "Buona", "Molto buona", "Eccellente"];

export const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]{2,}$/;
export const normalizeEmail = (e: string) => e.trim().toLowerCase();
export const isEmail = (e: string) => e.length <= 254 && EMAIL_RE.test(normalizeEmail(e));
