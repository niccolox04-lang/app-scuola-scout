import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
// Chiavi personali degli utenti: cifratura AES-256-GCM. La chiave di cifratura sta solo nelle variabili del server (KEYS_ENCRYPTION_SECRET).
type Env = Record<string, string | undefined>;
export const USER_KEY_PROVIDERS = ["groq", "gemini", "cerebras", "openrouter", "mistral", "nvidia", "kilo", "zai", "github", "agnes", "axforge", "cohere"] as const;
export const keysReady = (env: Env) => (env.KEYS_ENCRYPTION_SECRET || "").length >= 32;
const k32 = (env: Env) => createHash("sha256").update(env.KEYS_ENCRYPTION_SECRET || "").digest();

export function encryptKey(env: Env, plain: string): string {
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", k32(env), iv);
  const data = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64"), c.getAuthTag().toString("base64"), data.toString("base64")].join(".");
}
export function decryptKey(env: Env, blob: string): string | null {
  try {
    const [v, iv, tag, data] = blob.split(".");
    if (v !== "v1") return null;
    const d = createDecipheriv("aes-256-gcm", k32(env), Buffer.from(iv, "base64"));
    d.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([d.update(Buffer.from(data, "base64")), d.final()]).toString("utf8");
  } catch { return null; }
}
const rest = (env: Env) => {
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || "").replace(/\/$/, ""), key = env.SUPABASE_SERVICE_ROLE_KEY || "";
  return url && key ? { url, h: (key.startsWith("sb_") ? { apikey: key } : { apikey: key, Authorization: `Bearer ${key}` }) as Record<string, string> } : null;
};
// Usate dalla funzione AI: restituisce le chiavi personali decifrate dell'utente (solo in memoria, per la singola richiesta).
export async function loadOwnKeys(env: Env, fx: typeof fetch, uid: string): Promise<{ provider: string; key: string }[]> {
  const c = rest(env);
  if (!c || !keysReady(env) || !/^[0-9a-f-]{36}$/i.test(uid)) return [];
  try {
    const r = await fx(`${c.url}/rest/v1/user_api_keys?select=provider,key_enc&user_id=eq.${uid}`, { headers: c.h });
    if (!r.ok) return [];
    const rows = (await r.json()) as { provider: string; key_enc: string }[];
    return rows.map((x) => ({ provider: x.provider, key: decryptKey(env, x.key_enc) ?? "" })).filter((x) => x.key);
  } catch { return []; }
}
export const restFor = rest;
