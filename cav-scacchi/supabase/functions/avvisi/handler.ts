// Manda gli avvisi in coda. La chiama il database ogni minuto; chiunque altro la chiami può solo far partire avvisi già dovuti.
import { type Env, rpc } from '../_shared/http.ts';

const SITO = 'https://cav-scacchi.netlify.app';
const HOST = /^(fcm\.googleapis\.com|web\.push\.apple\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)$/;
const b64 = (x: ArrayBuffer | string): string => {
  const b = typeof x === 'string' ? new TextEncoder().encode(x) : new Uint8Array(x);
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
interface Chiavi { public: string; private: string }
const EC = { name: 'ECDSA', namedCurve: 'P-256' };

/** La firma si crea una volta sola: se due chiamate arrivano insieme vince la prima salvata. */
async function chiavi(env: Env): Promise<Chiavi> {
  const k = await rpc<Chiavi | null>(env, 'push_keys', {}, 'server');
  if (k) return k;
  const p = await crypto.subtle.generateKey(EC, true, ['sign', 'verify']) as CryptoKeyPair;
  return rpc<Chiavi>(env, 'push_keys', { p_public: b64(await crypto.subtle.exportKey('raw', p.publicKey)), p_private: JSON.stringify(await crypto.subtle.exportKey('jwk', p.privateKey)) }, 'server');
}
async function firma(k: Chiavi, origine: string): Promise<string> {
  const key = await crypto.subtle.importKey('jwk', JSON.parse(k.private), EC, false, ['sign']);
  const t = `${b64(JSON.stringify({ typ: 'JWT', alg: 'ES256' }))}.${b64(JSON.stringify({ aud: origine, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: SITO }))}`;
  return `vapid t=${t}.${b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(t)))}, k=${k.public}`;
}

export const handler = (env: Env, manda: typeof fetch = fetch) => async (req: Request): Promise<Response> => {
  const reply = (status: number, b: unknown) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } });
  if (req.method !== 'POST') return reply(405, { error: 'Metodo non valido' });
  try {
    const k = await chiavi(env);
    const subs = await rpc<{ id: string; endpoint: string }[]>(env, 'push_take', {}, 'server');
    const firme = new Map<string, Promise<string>>(); const via: string[] = [];
    await Promise.all(subs.map(async (s) => {
      const u = new URL(s.endpoint); if (!HOST.test(u.hostname)) { via.push(s.id); return; }
      if (!firme.has(u.origin)) firme.set(u.origin, firma(k, u.origin));
      try {
        const r = await manda(s.endpoint, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000), headers: { Authorization: await firme.get(u.origin)!, TTL: '43200', Urgency: 'normal', Topic: 'turno' } });
        if (r.status === 404 || r.status === 410) via.push(s.id);   // avvisi spenti o browser disinstallato
        else if (!r.ok) console.warn('avviso', u.hostname, r.status);
        await r.body?.cancel();
      } catch (e) { console.warn('avviso', u.hostname, e instanceof Error ? e.name : 'errore'); }
    }));
    if (via.length) await rpc(env, 'push_gone', { p_ids: via }, 'server');
    return reply(200, { ok: true });
  } catch { return reply(500, { ok: false }); }
};
