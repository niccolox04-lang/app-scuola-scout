import { normalizeEmail } from './domain';

export const MIN_PASSWORD_LENGTH = 12;

function characterClasses(password: string): number {
  return [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((re) => re.test(password)).length;
}

// Restituisce l'elenco dei problemi. Lista vuota = password accettabile.
export function passwordIssues(password: string, email: string): string[] {
  const issues: string[] = [];
  if (password.length < MIN_PASSWORD_LENGTH) {
    issues.push(`Almeno ${MIN_PASSWORD_LENGTH} caratteri`);
  }
  if (characterClasses(password) < 3) {
    issues.push('Usa almeno tre tipi di caratteri: minuscole, maiuscole, numeri, simboli');
  }
  // Ogni parte del nome utente (separata da punti, trattini, underscore) non deve comparire
  // nella password: "mario.rossi" vieta "mario", "rossi" e "mario.rossi".
  const localPart = normalizeEmail(email).split('@')[0] ?? '';
  const parts = localPart.split(/[^a-z0-9]+/).filter((p) => p.length >= 4);
  const lowered = password.toLowerCase();
  if (parts.some((p) => lowered.includes(p))) {
    issues.push('Non includere parti del tuo nome o della tua email');
  }
  issues.push(...weakPatterns(password));
  return issues;
}

// Indicatore visivo 0–4. Non sostituisce la policy: una password debole non passa comunque.
export function passwordStrength(password: string): 0 | 1 | 2 | 3 | 4 {
  if (password.length === 0) return 0;
  if (password.length < MIN_PASSWORD_LENGTH) return 1;
  const lengthScore = password.length >= 16 ? 2 : 1;
  const classes = characterClasses(password);
  const classScore = classes >= 4 ? 2 : classes >= 3 ? 1 : 0;
  return Math.min(4, lengthScore + classScore) as 0 | 1 | 2 | 3 | 4;
}

const WEAK_WORDS = ['password', 'passw0rd', 'qwerty', 'asdfgh', '123456', 'letmein', 'cavour', 'liceo', 'scuola', 'calcio', 'juventus', 'inter2', 'milan1', 'admin'];

// Controlli aggiuntivi, rispettati solo come richiesta di scelta migliore: elenco breve e sempre offline.
export function weakPatterns(password: string): string[] {
  const low = password.toLowerCase();
  const out: string[] = [];
  if (WEAK_WORDS.some((w) => low.includes(w))) out.push('Evita parole o sequenze molto comuni');
  if (/(.)\1{3,}/.test(password)) out.push('Evita lo stesso carattere ripetuto più di tre volte');
  return out;
}

export interface Check { ok: boolean; label: string }

// Requisiti mostrati come lista a spunta mentre si digita.
export function passwordChecks(password: string, email: string): Check[] {
  const all = passwordIssues(password, email);
  return [
    { ok: password.length >= MIN_PASSWORD_LENGTH, label: `Almeno ${MIN_PASSWORD_LENGTH} caratteri` },
    { ok: characterClasses(password) >= 3, label: 'Tre tipi tra minuscole, maiuscole, numeri, simboli' },
    { ok: !all.some((m) => m.includes('email')), label: 'Nessuna parte del tuo nome o della tua email' },
    { ok: password.length > 0 && weakPatterns(password).length === 0, label: 'Niente parole comuni o ripetizioni' },
  ];
}

export function strengthLabel(s: 0 | 1 | 2 | 3 | 4): string {
  return ['', 'Debole', 'Discreta', 'Buona', 'Ottima'][s] ?? '';
}

const SYLLABLES = ['ba', 'be', 'bi', 'bo', 'ca', 'co', 'da', 'de', 'di', 'fa', 'fo', 'ga', 'la', 'le', 'lo', 'ma', 'me', 'mi', 'mo', 'na', 'ne', 'no', 'pa', 'pe', 'po', 'ra', 're', 'ri', 'ro', 'sa', 'se', 'so', 'ta', 'te', 'to', 'va', 've', 'vi'];

// Password generata sul dispositivo con il generatore casuale del browser: non viene inviata né salvata.
export function generatePassword(random: (n: number) => number = secureInt): string {
  const word = () => {
    const w = Array.from({ length: 3 }, () => SYLLABLES[random(SYLLABLES.length)]).join('');
    return w.charAt(0).toUpperCase() + w.slice(1);
  };
  const symbols = '!?#$%&*+=';
  return `${word()}-${word()}-${word()}${random(90) + 10}${symbols[random(symbols.length)]}`;
}

function secureInt(max: number): number {
  const buf = new Uint32Array(1);
  const limit = Math.floor(0x100000000 / max) * max;
  do { crypto.getRandomValues(buf); } while (buf[0]! >= limit);
  return buf[0]! % max;
}

// Pausa lato interfaccia dopo accessi falliti ripetuti. La protezione vera resta nel servizio di autenticazione.
export function loginDelaySeconds(failures: number): number {
  if (failures < 3) return 0;
  return [5, 15, 30, 60][Math.min(failures - 3, 3)]!;
}
