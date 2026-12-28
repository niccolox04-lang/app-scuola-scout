// Utilità HTTP condivise. CORS limitato alle origini delle app e del sito principale.
// Origini autorizzate: i siti della suite (pubblici) + quelli impostati nei segreti, se presenti
const ALLOWED = [
  "https://cav-hub.netlify.app",
  "https://cav-arena-ucl4.netlify.app",
  "https://cav-audio.netlify.app",
  "https://cav-classics.netlify.app",
  "https://cav-materials.netlify.app",
  "http://localhost:3000",
  "http://localhost:3001",
  "http://localhost:3002",
  "http://localhost:8888",
  ...(Deno.env.get("ALLOWED_ORIGINS") || "").split(",").map((s) => s.trim()).filter(Boolean),
];

export function cors(req: Request): Record<string, string> {
  const origin = req.headers.get("origin") || "";
  return {
    "Access-Control-Allow-Origin": ALLOWED.includes(origin) ? origin : ALLOWED[0] || "null",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

export const preflight = (req: Request) => new Response(null, { status: 204, headers: cors(req) });

export const json = (req: Request, body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(req), "Content-Type": "application/json" } });

export const env = (k: string) => Deno.env.get(k) || "";
export const sbUrl = () => env("SUPABASE_URL").replace(/\/$/, "");

// Chiamata RPC al database con la service_role: mai dal browser
export async function rpc<T = unknown>(fn: string, args: Record<string, unknown>): Promise<T> {
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  const r = await fetch(`${sbUrl()}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  if (!r.ok) throw new Error(`rpc ${fn} ${r.status}`);
  const testo = await r.text(); // le funzioni void rispondono senza corpo
  return (testo ? JSON.parse(testo) : null) as T;
}

// Scarto immediato, senza chiamare nessun servizio: chiave pubblica, token anonimi, scaduti o illeggibili.
// NON e' la verifica (quella la fanno Auth e il database qui sotto): serve a non spendere chiamate per richieste abusive.
// Nessun limite per IP: gli studenti della scuola che hanno un accesso valido non sono mai toccati.
function sembraUtente(token: string): boolean {
  try {
    const p = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return p.role === "authenticated" && typeof p.sub === "string" && p.exp > Date.now() / 1000;
  } catch { return false; }
}

// Utente dal token di sessione. Richiede email confermata. Restituisce null se non valido.
export async function utente(req: Request): Promise<{ id: string; email: string } | null> {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!sembraUtente(token)) return null;
  const r = await fetch(`${sbUrl()}/auth/v1/user`, {
    headers: { apikey: env("SUPABASE_ANON_KEY"), Authorization: `Bearer ${token}` },
  });
  if (!r.ok) return null;
  const u = (await r.json()) as { id?: string; email?: string; email_confirmed_at?: string | null };
  // Solo account con mail istituzionale confermata (come in cav-materials)
  if (!u.id || !u.email || !u.email_confirmed_at || !u.email.toLowerCase().endsWith("@lcavour.it")) return null;
  // Sospensione e revoca lette adesso dal database, con il token dell'utente. Qualsiasi errore = negato.
  const a = await fetch(`${sbUrl()}/rest/v1/rpc/accesso_attivo`, {
    method: "POST", headers: { apikey: env("SUPABASE_ANON_KEY"), Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: "{}",
  });
  if (!a.ok || (await a.json()) !== true) return null;
  return { id: u.id, email: u.email };
}

export async function sha256(s: string): Promise<string> {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

export const APPS = ["arena", "audio", "classics", "materials"];
