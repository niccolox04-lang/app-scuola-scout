// Cookie di sessione firmato (HMAC-SHA256). Funziona sia nelle Netlify Functions sia nel Netlify Edge.
const enc = new TextEncoder();

function b64u(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function unb64u(s: string): Uint8Array<ArrayBuffer> {
  let t = s.replace(/-/g, "+").replace(/_/g, "/");
  while (t.length % 4) t += "=";
  return Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
}

async function chiave(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function firma(payload: Record<string, unknown>, secret: string): Promise<string> {
  const corpo = b64u(enc.encode(JSON.stringify(payload)));
  const firmaBytes = new Uint8Array(await crypto.subtle.sign("HMAC", await chiave(secret), enc.encode(corpo)));
  return corpo + "." + b64u(firmaBytes);
}

export async function verifica(token: string, secret: string): Promise<Record<string, unknown> | null> {
  const parti = token.split(".");
  if (parti.length !== 2) return null;
  const [corpo, sig] = parti;
  const ok = await crypto.subtle.verify("HMAC", await chiave(secret), unb64u(sig), enc.encode(corpo));
  if (!ok) return null;
  try {
    return JSON.parse(new TextDecoder().decode(unb64u(corpo)));
  } catch {
    return null;
  }
}
