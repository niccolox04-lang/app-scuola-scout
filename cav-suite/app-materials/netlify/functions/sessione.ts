// Sessione di un'app. Il codice monouso (dal sito principale) diventa una sessione registrata nel database.
// POST { code, verificatore }                    -> consuma il codice e restituisce il token di verifica
//   il browser lo verifica con Supabase Auth: il limite di /verify conta cosi' il suo indirizzo, non quello del server
// POST { code, verificatore } + Authorization    -> crea la sessione A NOME DELL'UTENTE e imposta il cookie cav_sess (firmato)
// DELETE + Authorization utente -> revoca la sessione del cookie (solo se e' di quell'utente) e cancella il cookie
// Nessuna chiave privilegiata: solo la chiave pubblica e il token dell'utente. Segreti richiesti: COOKIE_SECRET, CAV_SERVER_KEY.
import { firma, verifica } from "../lib/cookie.ts";

const APP = "materials";
const SUPA = "https://leiulwaaexzixkiemamq.supabase.co";
const ANON = "sb_publishable_ST9eYkxiX5l8q9v3SOlp4w_4Xqek_aL";
const DURATA = 8 * 3600; // uguale a quella fissata dal database in sessione_apri
const CANCELLA = "cav_sess=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict";

function json(corpo: unknown, stato = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(corpo), {
    status: stato,
    headers: { "content-type": "application/json", "cache-control": "no-store", ...extra },
  });
}

async function rpcUtente(fn: string, args: Record<string, unknown>, accesso: string): Promise<unknown> {
  const r = await fetch(`${SUPA}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: ANON, Authorization: `Bearer ${accesso}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  if (!r.ok) throw Object.assign(new Error(`rpc ${fn} ${r.status}`), { status: r.status });
  return r.json();
}

export default async (req: Request, context?: { ip?: string }) => {
  const segreto = process.env.COOKIE_SECRET ?? "", chiave = process.env.CAV_SERVER_KEY ?? "";
  if (!segreto || !chiave) return json({ error: "configurazione" }, 500);

  if (req.method === "DELETE") {
    const m = (req.headers.get("cookie") ?? "").match(/(?:^|;\s*)cav_sess=([^;]+)/);
    const accesso = (req.headers.get("authorization") ?? "").match(/^Bearer (.+)$/)?.[1];
    let revocata = false;
    if (m && accesso) {
      const p = await verifica(m[1], segreto).catch(() => null);
      if (p && p.app === APP && typeof p.tok === "string") {
        revocata = (await rpcUtente("sessione_chiudi", { p_token: p.tok }, accesso).catch(() => false)) === true;
      }
    }
    return json({ ok: true, revocata }, 200, { "set-cookie": CANCELLA });
  }
  if (req.method !== "POST") return json({ error: "metodo" }, 405);

  let code = "", verificatore = "";
  try { const c = await req.json(); code = String(c.code ?? ""); verificatore = String(c.verificatore ?? ""); } catch { return json({ error: "richiesta" }, 400); }
  if (!code || code.length > 200 || !/^[0-9a-f]{64}$/.test(verificatore)) return json({ error: "richiesta" }, 400);

  const accesso = (req.headers.get("authorization") ?? "").match(/^Bearer (.+)$/)?.[1];
  if (!accesso) {
    // 1) Il codice monouso diventa un token di verifica (sessione-scambia, con codice che si consuma una sola volta)
    const r1 = await fetch(`${SUPA}/functions/v1/sessione-scambia`, {
      method: "POST",
      // chiave del server (non privilegiata) e IP visto da Netlify: lo scambio rifiuta chi chiama Supabase direttamente
      headers: { "Content-Type": "application/json", apikey: ANON, "x-cav-server": chiave, "x-cav-ip": context?.ip ?? "" },
      body: JSON.stringify({ code, verificatore, app: APP }),
    });
    if (r1.status === 429) return json({ error: "troppe_richieste" }, 429, { "retry-after": "60" });
    if (r1.status >= 500) return json({ error: "servizio" }, 503);
    if (!r1.ok) return json({ error: "codice_non_valido" }, 401);
    const { token_hash, type } = await r1.json();
    return json({ token_hash, type }); // nessun cookie finche' l'utente non e' verificato
  }

  // 3) Sessione registrata a nome dell'utente: il database controlla identita', abilitazione, codice e verificatore
  let tok: unknown;
  try {
    tok = await rpcUtente("sessione_apri", { p_codice: code, p_app: APP, p_verificatore: verificatore }, accesso);
  } catch (e) {
    const stato = (e as { status?: number }).status ?? 503;
    if (stato === 429) return json({ error: "troppe_richieste" }, 429, { "retry-after": "60" });
    return json({ error: "sessione" }, stato >= 500 ? 503 : 403);
  }
  if (typeof tok !== "string") return json({ error: "sessione" }, 403);

  // 4) Cookie firmato con il token casuale della sessione (nel database c'e' solo il suo hash)
  const exp = Math.floor(Date.now() / 1000) + DURATA;
  const cookie = await firma({ app: APP, tok, exp }, segreto);
  return json(
    { ok: true },
    200,
    { "set-cookie": `cav_sess=${cookie}; Path=/; Max-Age=${DURATA}; HttpOnly; Secure; SameSite=Strict` }
  );
};
