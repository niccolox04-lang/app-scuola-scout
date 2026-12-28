// Aiuti comuni alle Edge Function. Usano solo fetch, così girano uguali in Deno e nei test.
export type Env = (name: string) => string | undefined;

const named = (raw: string | undefined): string | undefined => {
  if (!raw) return undefined;
  try { const o = JSON.parse(raw); return o.default ?? (Object.values(o)[0] as string); } catch { return undefined; }
};
export const publishableKey = (env: Env) => named(env('SUPABASE_PUBLISHABLE_KEYS')) ?? env('SUPABASE_ANON_KEY') ?? '';
export const secretKey = (env: Env) => named(env('SUPABASE_SECRET_KEYS')) ?? env('SUPABASE_SERVICE_ROLE_KEY') ?? '';

export function cors(req: Request, env: Env): Record<string, string> {
  // APP_ORIGIN: indirizzi del sito separati da virgola. Se manca, si accetta qualunque origine (l'accesso resta protetto dal token).
  const allowed = (env('APP_ORIGIN') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const origin = req.headers.get('origin') ?? '';
  return {
    'Access-Control-Allow-Origin': !allowed.length ? '*' : allowed.includes(origin) ? origin : allowed[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS', Vary: 'Origin',
  };
}

export class Refused extends Error {
  status: number;
  constructor(message: string, status = 400) { super(message); this.status = status; }
}

/** Chiama una funzione del database: come utente (con il suo token) oppure come server. */
export async function rpc<T>(env: Env, name: string, args: unknown, auth: { token: string } | 'server'): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (auth === 'server') {
    const k = secretKey(env);
    headers.apikey = k;
    if (k.startsWith('eyJ')) headers.Authorization = `Bearer ${k}`; // solo le vecchie chiavi JWT vanno anche qui
  } else { headers.apikey = publishableKey(env); headers.Authorization = `Bearer ${auth.token}`; }
  const r = await fetch(`${env('SUPABASE_URL')}/rest/v1/rpc/${name}`, { method: 'POST', headers, body: JSON.stringify(args) });
  const body = await r.json().catch(() => null);
  if (!r.ok) {
    // P0001: messaggi scritti per l'utente. Il resto non si mostra.
    if (body?.code === 'P0001') throw new Refused(body.message);
    if (r.status === 401 || body?.code === '42501') throw new Refused('Accedi di nuovo per continuare', 401);
    console.error('rpc', name, r.status, body?.code);
    throw new Refused('Il server non risponde. Riprova tra poco.', 502);
  }
  return body as T;
}

export function serve(env: Env, run: (body: Record<string, unknown>, token: string) => Promise<unknown>) {
  return async (req: Request): Promise<Response> => {
    const h = cors(req, env);
    if (req.method === 'OPTIONS') return new Response('ok', { headers: h });
    const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...h, 'Content-Type': 'application/json' } });
    try {
      if (req.method !== 'POST') throw new Refused('Metodo non valido', 405);
      const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
      if (!token) throw new Refused('Accedi per continuare', 401);
      const text = await req.text();
      if (text.length > 24_000) throw new Refused('Richiesta troppo lunga', 413);
      let body: unknown;
      try { body = JSON.parse(text); } catch { throw new Refused('Richiesta non valida'); }
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Refused('Richiesta non valida');
      return reply(200, await run(body as Record<string, unknown>, token));
    } catch (e) {
      if (e instanceof Refused) return reply(e.status, { error: e.message });
      console.error(e instanceof Error ? e.message : 'errore');
      return reply(500, { error: 'Qualcosa è andato storto. Riprova.' });
    }
  };
}
