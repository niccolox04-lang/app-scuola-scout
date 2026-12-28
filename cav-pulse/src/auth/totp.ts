/** Codici a tempo (TOTP, RFC 6238, SHA-1, 6 cifre, 30 s): compatibili con le app di autenticazione comuni. */
import { hmacSha1, randomBytes, randomInt, sha256 } from "./crypto";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function base32Encode(b: Uint8Array): string {
  let bits = 0, val = 0, out = "";
  for (const x of b) { val = (val << 8) | x; bits += 8; while (bits >= 5) { out += ALPHABET[(val >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += ALPHABET[(val << (5 - bits)) & 31];
  return out;
}
export function base32Decode(s: string): Uint8Array {
  let bits = 0, val = 0; const out: number[] = [];
  for (const c of s.replace(/[\s=-]/g, "").toUpperCase()) {
    const i = ALPHABET.indexOf(c); if (i < 0) throw new Error("base32");
    val = (val << 5) | i; bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Uint8Array.from(out);
}

export const newSecret = () => base32Encode(randomBytes(20));
export const counterAt = (ms: number, step = 30) => Math.floor(ms / 1000 / step);

export async function hotp(secret: string, counter: number, digits = 6): Promise<string> {
  const msg = new Uint8Array(8); new DataView(msg.buffer).setBigUint64(0, BigInt(counter));
  const h = await hmacSha1(base32Decode(secret), msg);
  const o = h[h.length - 1] & 15;
  const n = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 10 ** digits).padStart(digits, "0");
}
export const totpAt = (secret: string, ms: number) => hotp(secret, counterAt(ms));

/** Restituisce il contatore valido (tolleranza ±1 intervallo) o null. Il chiamante rifiuta contatori già usati. */
export async function verifyTotp(secret: string, code: string, ms: number, after = -1): Promise<number | null> {
  const c = code.replace(/\s/g, "");
  if (!/^\d{6}$/.test(c)) return null;
  const now = counterAt(ms);
  for (const k of [now, now - 1, now + 1]) if (k > after && (await hotp(secret, k)) === c) return k;
  return null;
}

export const otpauthUri = (issuer: string, account: string, secret: string) =>
  `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;

/** Codici di recupero monouso, mostrati una sola volta; si conserva solo l'impronta. */
const RC = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export function newRecoveryCodes(n = 8): string[] {
  return Array.from({ length: n }, () => { const s = Array.from({ length: 10 }, () => RC[randomInt(RC.length)]).join(""); return `${s.slice(0, 5)}-${s.slice(5)}`; });
}
export const hashRecovery = (code: string) => sha256("rc:" + code.replace(/[\s-]/g, "").toUpperCase());
