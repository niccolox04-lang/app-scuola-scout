/** Primitive crittografiche (WebCrypto). Nessuna libreria esterna. */
const enc = new TextEncoder();
const subtle = () => globalThis.crypto.subtle;

export const bytesToB64u = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const b64uToBytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
export const randomBytes = (n: number) => globalThis.crypto.getRandomValues(new Uint8Array(n));
export const randomToken = () => bytesToB64u(randomBytes(32));
/** Intero casuale uniforme in [0, max) senza bias di modulo. */
export function randomInt(max: number) {
  const lim = Math.floor(0x1_0000_0000 / max) * max;
  for (;;) { const v = new Uint32Array(1); globalThis.crypto.getRandomValues(v); if (v[0] < lim) return v[0] % max; }
}

export async function sha256(text: string): Promise<string> {
  return bytesToB64u(new Uint8Array(await subtle().digest("SHA-256", enc.encode(text) as BufferSource)));
}

export async function pbkdf2(password: string, salt: Uint8Array, iterations: number): Promise<string> {
  const key = await subtle().importKey("raw", enc.encode(password.normalize("NFKC")) as BufferSource, "PBKDF2", false, ["deriveBits"]);
  const bits = await subtle().deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations }, key, 256);
  return bytesToB64u(new Uint8Array(bits));
}

/** Confronto a tempo costante (a parità di lunghezza). */
export function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export async function hmacSha1(key: Uint8Array, msg: Uint8Array): Promise<Uint8Array> {
  const k = await subtle().importKey("raw", key as BufferSource, { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  return new Uint8Array(await subtle().sign("HMAC", k, msg as BufferSource));
}
