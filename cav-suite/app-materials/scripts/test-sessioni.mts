// Sessioni delle app (029) su database locale PGlite.
// REALE: SQL di 020b/029/rollback (RLS, grant, trigger, funzioni), sessione.ts e gate.ts delle 4 app, Edge Function
// sessione-scambia e utente() di _shared/http.ts. SIMULATI: Supabase Auth, PostgREST (incluso il richiamo di
// db_pre_request e i claim del JWT), Storage (solo la sua tabella con RLS).
//   npm run test:sessioni
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { firma } from "../netlify/lib/cookie.ts";
import sArena from "../../arena-sito/netlify/functions/sessione.ts";
import gArena from "../../arena-sito/netlify/edge-functions/gate.ts";
import sAudio from "../../app-audio/netlify/functions/sessione.ts";
import gAudio from "../../app-audio/netlify/edge-functions/gate.ts";
import sClassics from "../../app-classics/netlify/functions/sessione.ts";
import gClassics from "../../app-classics/netlify/edge-functions/gate.ts";
import sMaterials from "../netlify/functions/sessione.ts";
import gMaterials from "../netlify/edge-functions/gate.ts";

const APPS = { arena: [sArena, gArena], audio: [sAudio, gAudio], classics: [sClassics, gClassics], materials: [sMaterials, gMaterials] } as const;
type App = keyof typeof APPS;
const SQL = (f: string) => readFileSync(`../proposte-sessioni/${f}`, "utf8");
let ok = 0, ko = 0;
const t = (nome: string, cond: boolean, extra = "") => { cond ? ok++ : ko++; console.log((cond ? "PASS " : "FAIL ") + nome + (extra ? " — " + extra : "")); };

// Con PG_DIR (cartella con embedded-postgres + pg, vedi test-pg-reale.mjs) gira su PostgreSQL vero; senza, su PGlite.
async function apriDb() {
  if (!process.env.PG_DIR) return new PGlite({ extensions: { pgcrypto } }) as any;
  const req = createRequire(join(process.env.PG_DIR, "x.js"));
  const Server = req("embedded-postgres").default ?? req("embedded-postgres"), pg = req("pg");
  const dir = join(process.env.PG_DIR, "dati-sessioni-" + process.pid); rmSync(dir, { recursive: true, force: true });
  const PORTA0 = Number(process.env.PG_PORT ?? 54331);
  const server = new Server({ databaseDir: dir, user: "postgres", password: "pw", port: PORTA0, persistent: false });
  await server.initialise(); await server.start(); await server.createDatabase("t");
  const PORTA = Number(process.env.PG_PORT ?? 54331);
  const apriConn = async () => { const c = new pg.Client({ host: "127.0.0.1", port: PORTA, user: "postgres", password: "pw", database: "t" }); await c.connect(); return c; };
  const c = await apriConn();
  console.log((await c.query("select version() v")).rows[0].v.slice(0, 40));
  return {
    query: async (sql: string, p: unknown[] = []) => { const r = await c.query(sql, p); return { rows: r.rows, affectedRows: r.rowCount }; },
    exec: (sql: string) => c.query(sql),
    apriConn, chiudi: async () => { await c.end(); await server.stop(); },
  };
}
const db = await apriDb();
const q = async (sql: string, p: unknown[] = []) => (await db.query(sql, p)).rows as any[];
const ID = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const A = ID(1), B = ID(2), ADMIN = ID(3), INCOMPLETO = ID(4), ESTERNO = ID(5);
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const casuale = () => randomBytes(32).toString("hex");

// ---------- schema simulato (colonne e funzioni lette dal database remoto)
await db.exec(`
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls; create role authenticator nologin;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
create schema extensions; create extension pgcrypto schema extensions;
create schema auth; create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz default now(), email_change text default '');
create table auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade, not_after timestamptz);
create table auth.one_time_tokens (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade, token_hash text not null);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
grant usage on schema auth to anon, authenticated, service_role;
create schema core;
create table core.profili (id uuid primary key references auth.users(id) on delete cascade, anno int, sezione char(1), ruolo text default 'studente', sospeso boolean not null default false);
alter table core.profili enable row level security;
create table core.passaggi (id bigserial primary key, hash_codice text not null unique, profilo_id uuid not null references core.profili(id) on delete cascade,
  app text not null check (app in ('arena','audio','classics','materials')), scade_il timestamptz not null default now() + interval '1 minute', usato_il timestamptz, creato_il timestamptz not null default now());
alter table core.passaggi enable row level security;
create table core.admin_autorizzati (email text primary key, attivo boolean not null default true);
create table core.admin_sblocchi (user_id uuid primary key, scade_il timestamptz not null, creato_il timestamptz not null default now());
create table core.admin_registro (id bigint generated always as identity primary key, quando timestamptz not null default now(), email text, azione text not null, esito text not null, dettaglio text);
create function public.passaggio_crea(p_hash text, p_profilo uuid, p_app text) returns void language sql security definer set search_path = '' as $$ insert into core.passaggi (hash_codice, profilo_id, app) values (p_hash, p_profilo, p_app); $$;
create function public.passaggio_consuma(p_hash text, p_app text) returns uuid language sql security definer set search_path = '' as $$ update core.passaggi set usato_il = now() where hash_codice = p_hash and app = p_app and usato_il is null and scade_il > now() returning profilo_id; $$;
create function public.profilo_completo_per(p_uid uuid) returns boolean language sql security definer set search_path = '' as $$ select exists (select 1 from core.profili p where p.id = p_uid and p.anno is not null and p.sezione is not null and not p.sospeso); $$;
create function public.classics_is_admin() returns boolean language sql security definer set search_path = '' as $$ select false $$;
create function public.admin_center_ok() returns boolean language sql security definer set search_path = '' as $$
  select exists (select 1 from core.admin_autorizzati a join auth.users u on lower(u.email) = a.email join core.admin_sblocchi s on s.user_id = u.id join core.profili p on p.id = u.id
    where u.id = auth.uid() and a.attivo and u.email_confirmed_at is not null and s.scade_il > now() and p.ruolo = 'admin' and not p.sospeso); $$;
revoke all on function public.passaggio_crea(text,uuid,text), public.passaggio_consuma(text,text), public.profilo_completo_per(uuid) from public, anon, authenticated;
revoke all on function public.admin_center_ok(), public.classics_is_admin() from public, anon;
-- dati di un'app, file in Storage e una funzione che ignora la RLS (come molte RPC esistenti)
create table public.note (id serial primary key, owner uuid not null, testo text);
alter table public.note enable row level security;
create policy note_mie on public.note for all to authenticated using (owner = auth.uid()) with check (owner = auth.uid());
grant select, insert, update, delete on public.note to authenticated; grant usage on sequence public.note_id_seq to authenticated;
create schema storage; create table storage.objects (id serial primary key, owner uuid, name text);
alter table storage.objects enable row level security;
create policy file_miei on storage.objects for select to authenticated using (owner = auth.uid());
grant usage on schema storage to authenticated; grant select on storage.objects to authenticated;
-- scheda di Materials (colonne come in produzione) e registro d'uso dell'AI
create table public.materiali_materiali (id serial primary key, titolo text, descrizione text, materia text, tag text[], visibilita text, sezione text,
  nascosto boolean default false, in_evidenza boolean default false, dimensione int, mime text, download_count int default 0);
grant select, update on public.materiali_materiali to authenticated;
insert into public.materiali_materiali (titolo, dimensione) values ('t', 10);
create schema ai; create table ai.utilizzo (id bigserial primary key, profilo_id uuid, app text not null, provider text, chiave_id bigint,
  esito text not null check (esito in ('ok','errore','limite')), creato_il timestamptz not null default now());
create function public.note_conta_tutte() returns int language sql security definer set search_path = '' as $$ select count(*)::int from public.note $$;
`);
for (const [id, email, anno, ruolo] of [[A, "a@lcavour.it", 3, "studente"], [B, "b@lcavour.it", 4, "studente"], [ADMIN, "adm@lcavour.it", 5, "admin"], [INCOMPLETO, "i@lcavour.it", null, "studente"], [ESTERNO, "e@altro.it", 2, "studente"]] as const) {
  await db.query("insert into auth.users (id, email) values ($1, $2)", [id, email]);
  await db.query("insert into core.profili (id, anno, sezione, ruolo) values ($1, $2, $3, $4)", [id, anno, anno ? "A" : null, ruolo]);
  await db.query("insert into public.note (owner, testo) values ($1, 'mia')", [id]);
  await db.query("insert into storage.objects (owner, name) values ($1, 'f')", [id]);
}
await db.query("insert into core.admin_autorizzati (email) values ('adm@lcavour.it')");
await db.exec(SQL("020b_sessioni_app.sql"));
await db.exec(SQL("029_sessioni_senza_service_role.sql"));
const CHIAVE = randomBytes(32).toString("hex"); // CAV_SERVER_KEY finta: nel database va solo l'hash
const IP = "203.0.113.10"; // l'unico indirizzo pubblico della "scuola"
await db.query("insert into core.chiave_server (hash) values ($1)", [sha(CHIAVE)]);

// ---------- identita' e PostgREST simulati
type Jwt = { sub: string; sid: string } | null;
// forma di un vero token (header.payload.firma), senza firma
const token = (j: NonNullable<Jwt>) => `x.${Buffer.from(JSON.stringify({ sub: j.sub, session_id: j.sid, role: "authenticated", exp: Math.floor(Date.now() / 1000) + 3600 })).toString("base64url")}.y`;
const daToken = (s: string): Jwt => { try { const p = JSON.parse(Buffer.from(s.replace(/^Bearer /, "").split(".")[1], "base64url").toString()); return { sub: p.sub, sid: p.session_id }; } catch { return null; } };
async function login(sub: string): Promise<NonNullable<Jwt>> {
  return { sub, sid: (await q("insert into auth.sessions (user_id) values ($1) returning id", [sub]))[0].id };
}
async function come<T>(ruolo: string, j: Jwt, f: () => Promise<T>, percorso = ""): Promise<T> {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claims', $2, false), set_config('request.path', $3, false)`,
    [j?.sub ?? "", JSON.stringify({ role: ruolo, sub: j?.sub, session_id: j?.sid }), percorso]);
  await db.exec(`set role ${ruolo}`);
  try { return await f(); } finally { await db.exec("reset role"); }
}
// come la Data API: prima il controllo per richiesta, poi la query
const api = (j: Jwt, sql: string, p: unknown[] = [], percorso = "/tabella", ruolo = j ? "authenticated" : "anon") =>
  come(ruolo, j, async () => { await db.query("select public.cav_pre_request()"); return (await db.query(sql, p)); }, percorso);
const errore = async (f: () => Promise<unknown>): Promise<string> => { try { await f(); return ""; } catch (e) { return `${(e as any).code} ${(e as Error).message}`; } };
const diretto = (ruolo: string, j: Jwt, sql: string, p: unknown[] = []) => errore(() => come(ruolo, j, () => db.query(sql, p)));
const rpcRest = async (j: Jwt, fn: string, args: Record<string, unknown>, ruolo?: string) => {
  const k = Object.keys(args);
  return (await api(j, `select public.${fn}(${k.map((n, i) => `${n} => $${i + 1}`).join(", ")}) as v`, k.map((n) => args[n]), `/rpc/${fn}`, ruolo) as any).rows[0].v;
};

const SERVICE = "chiave-service-finta", SEGRETO = "segreto-di-prova-solo-locale";
const PUBBLICA = "sb_publishable_ST9eYkxiX5l8q9v3SOlp4w_4Xqek_aL";
process.env.COOKIE_SECRET = SEGRETO;
process.env.CAV_SERVER_KEY = CHIAVE;
let scambia!: (r: Request) => Promise<Response>;
(globalThis as any).Deno = {
  env: { get: (n: string) => ({ COOKIE_SECRET: SEGRETO, CAV_SERVER_KEY: process.env.CAV_SERVER_KEY, SUPABASE_URL: "https://leiulwaaexzixkiemamq.supabase.co", SUPABASE_SERVICE_ROLE_KEY: SERVICE, SUPABASE_ANON_KEY: PUBBLICA } as Record<string, string>)[n] },
  serve: (h: typeof scambia) => { scambia = h; },
};
await import("../../supabase/functions/sessione-scambia/index.ts");
const { utente } = await import("../../supabase/functions/_shared/http.ts");

const chiamate: { url: string; auth: string; apikey: string }[] = [];
let guasto = false, verifiche = 0;
const risposta = (c: unknown, s = 200) => new Response(JSON.stringify(c), { status: s, headers: { "content-type": "application/json" } });
const STATI: Record<string, number> = { PT403: 403, PT429: 429, "42501": 403 };
globalThis.fetch = (async (url: string, init: RequestInit = {}) => {
  const h = new Headers(init.headers), corpo = init.body ? JSON.parse(String(init.body)) : {};
  const auth = h.get("authorization") ?? "";
  if (guasto) throw new Error("rete");
  if (url.endsWith("/functions/v1/sessione-scambia")) { chiamate.push({ url, auth, apikey: h.get("apikey") ?? "" }); return scambia(new Request(url, init)); }
  if (url.includes("/auth/v1/admin/users/")) return risposta({ email: url.split("/").pop() }); // l'"email" finta e' l'id
  if (url.endsWith("/auth/v1/admin/generate_link")) return risposta({ hashed_token: corpo.email });
  if (url.endsWith("/auth/v1/verify")) { verifiche++; const j = await login(corpo.token_hash); return risposta({ access_token: token(j), refresh_token: "r", user: { id: j.sub } }); }
  // GoTrue "ottimista": non controlla la revoca, cosi' si prova che il controllo lo fa il database
  if (url.endsWith("/auth/v1/user")) { const j = daToken(auth)!; const [u] = await q("select email, email_confirmed_at from auth.users where id = $1", [j.sub]); return risposta({ id: j.sub, ...u }); }
  const servizio = auth === `Bearer ${SERVICE}`;
  if (!servizio) chiamate.push({ url, auth, apikey: h.get("apikey") ?? "" });
  const j = servizio ? null : daToken(auth);
  try {
    return risposta(await rpcRest(j, url.split("/rest/v1/rpc/")[1], corpo, servizio ? "service_role" : undefined));
  } catch (e) { return risposta({ message: (e as Error).message }, STATI[(e as any).code] ?? 400); }
}) as typeof fetch;

// ---------- percorso reale: l'app crea il verificatore, l'Hub chiede il codice, l'app lo scambia
const hubDi: Record<string, NonNullable<Jwt>> = {};
const hub = async (uid: string) => {
  if (!hubDi[uid] || !(await q("select 1 from auth.sessions where id = $1", [hubDi[uid].sid])).length) hubDi[uid] = await login(uid);
  return hubDi[uid];
};
const invecchia = () => q("update core.passaggi set creato_il = creato_il - interval '2 hours'"); // azzera il conteggio dei limiti
async function chiedi(uid: string, app: App) {
  await invecchia();
  const v = casuale();
  const code = (await rpcRest(await hub(uid), "passaggio_richiedi", { p_app: app, p_sfida: sha(v) })) as string;
  return { code, v };
}
const passo = (app: App, code: string, verificatore?: string, accesso?: string) =>
  APPS[app][0](new Request("https://x/.netlify/functions/sessione", { method: "POST", headers: accesso ? { authorization: `Bearer ${accesso}` } : {}, body: JSON.stringify({ code, verificatore }) }), { ip: IP });
const verificaAuth = async (token_hash: string) => (await fetch("https://leiulwaaexzixkiemamq.supabase.co/auth/v1/verify", { method: "POST", body: JSON.stringify({ type: "magiclink", token_hash }) })).json() as Promise<any>;
// i tre passi come li fa il browser: scambio, verifica su Auth, apertura della sessione
async function post(app: App, code: string, verificatore?: string): Promise<Response> {
  const r1 = await passo(app, code, verificatore);
  if (r1.status !== 200) return r1;
  const s = await verificaAuth((await r1.json()).token_hash);
  const r3 = await passo(app, code, verificatore, s.access_token);
  return r3.status === 200 ? new Response(JSON.stringify(s), { headers: r3.headers }) : r3;
}
const cookieDi = (r: Response) => (r.headers.get("set-cookie") ?? "").split(";")[0];
async function entraCompleto(uid: string, app: App) {
  const { code, v } = await chiedi(uid, app);
  const r = await post(app, code, v);
  if (r.status !== 200) return { cookie: "", jwt: null as Jwt };
  return { cookie: cookieDi(r), jwt: daToken((await r.json()).access_token) };
}
const scambio = async (corpo: unknown, chiave: string | null = CHIAVE, ip = IP) => (await scambia(new Request("https://x/functions/v1/sessione-scambia",
  { method: "POST", headers: { "x-cav-ip": ip, ...(chiave ? { "x-cav-server": chiave } : {}) }, body: JSON.stringify(corpo) }))).status;
const consuma = (code: string, app: App, v: string) =>
  rpcRest(null, "passaggio_consuma", { p_hash: sha(code), p_app: app, p_verificatore: v, p_chiave: CHIAVE, p_ip: IP }, "service_role");
const controlla = (tok: string | null, app: App, chiave: string | null = CHIAVE) => rpcRest(null, "sessione_controlla", { p_token: tok, p_app: app, p_chiave: chiave });
const contatori = async () => (await q("select coalesce(sum(n), 0)::int n from core.limiti"))[0].n as number;
// i contatori sono a finestre di un minuto: per non scavalcarne una a meta' prova
const finestraLibera = async () => { await q("delete from core.limiti"); const s = new Date().getSeconds(); if (s > 40) await new Promise((r) => setTimeout(r, (61 - s) * 1000)); };
const esci = (app: App, cookie: string, j: Jwt) =>
  APPS[app][0](new Request("https://x/.netlify/functions/sessione", { method: "DELETE", headers: { cookie, ...(j ? { authorization: `Bearer ${token(j)}` } : {}) } }));
async function pagina(app: App, cookie = "", percorso = "/", accept = "text/html"): Promise<Response | "dentro"> {
  const r = await APPS[app][1](new Request("https://x" + percorso, { headers: { accept, ...(cookie ? { cookie } : {}) } }), {});
  return r ?? "dentro";
}
const dentro = async (app: App, cookie: string) => (await pagina(app, cookie)) === "dentro";
const tokenDi = (cookie: string): string => JSON.parse(Buffer.from(cookie.split("=")[1].split(".")[0], "base64url").toString()).tok;
const righe = async () => (await q("select count(*)::int n from core.app_sessions"))[0].n as number;
const nomi = Object.keys(APPS) as App[];
const edge = async (j: NonNullable<Jwt>) => utente(new Request("https://x", { headers: { authorization: `Bearer ${token(j)}` } }));

// ---------- non autenticato
for (const app of nomi) {
  const r = await pagina(app);
  const html = r === "dentro" ? "" : await r.text();
  t(`${app}: senza sessione solo la pagina di ingresso`, r !== "dentro" && r.status === 401 && html.includes("/cav-accesso.js") && !html.includes("<div id="));
  const s = await pagina(app, "", "/assets/index.js", "*/*");
  t(`${app}: file statico senza sessione negato`, s !== "dentro" && s.status === 302);
  const p = await pagina(app, "", "/paginajs", "*/*");
  t(`${app}: percorso che finisce per "js" senza punto non e' statico`, p !== "dentro");
}
const jA = await hub(A), jB = await hub(B);
for (const f of ["passaggio_richiedi('arena',repeat('a',64))", "sessione_apri('x','arena','y')", "sessione_chiudi('x')", `sessioni_revoca_admin('${A}')`, "stato_accesso()", `passaggio_consuma('x','arena','y','k','ip')`, `revoca_tutto('${A}','x')`]) {
  t(`anonimo non chiama ${f.split("(")[0]}`, /permission denied/.test(await diretto("anon", null, `select public.${f}`)));
}
for (const f of ["sessione_crea($1,'arena',600)", "sessione_valida($1,'arena')", "sessione_revoca($1,'x')", "sessioni_revoca_utente($1,'x')", "revoca_tutto($1,'x')", "accesso_valido($1,$1)", "passaggio_consuma($1::text,'arena','y','k','ip')"]) {
  t(`utente non chiama la funzione server ${f.split("(")[0]}`, /permission denied/.test(await diretto("authenticated", jA, `select public.${f}`, [A])));
}
t("utente non legge codici e sessioni", /permission denied/.test(await diretto("authenticated", jA, "select * from core.app_sessions")) && /permission denied/.test(await diretto("authenticated", jA, "select * from core.passaggi")));
t("anonimo e utente non leggono chiave del server e contatori", (await Promise.all(["core.chiave_server", "core.limiti"].flatMap((x) => [diretto("anon", null, `select * from ${x}`), diretto("authenticated", jA, `select * from ${x}`)]))).every((e) => /permission denied/.test(e)));
const anonime = (await q("select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public','core') and p.proname = any($1) and has_function_privilege('anon', p.oid, 'execute') order by 1",
  [["accesso_valido","accesso_attivo","stato_accesso","cav_pre_request","passaggio_richiedi","passaggio_consuma","sessione_apri","sessione_controlla","sessione_chiudi","revoca_tutto","al_sospendere","sessioni_revoca_admin","da_server_cav","conta"]])).map((x) => x.proname);
t("funzioni della 029 eseguibili da anonimo: solo sessione_controlla e cav_pre_request", anonime.join() === "cav_pre_request,sessione_controlla", anonime.join());
t("pre-request registrato su authenticator", (await q("select s.setconfig::text c from pg_db_role_setting s join pg_roles r on r.oid = s.setrole where r.rolname = 'authenticator'"))[0]?.c.includes("pgrst.db_pre_request=public.cav_pre_request"));

// ---------- autenticato, in tutte le app
const cookie = {} as Record<App, string>;
for (const app of nomi) {
  cookie[app] = (await entraCompleto(A, app)).cookie;
  t(`${app}: utente autorizzato entra`, !!cookie[app] && (await dentro(app, cookie[app])));
}
const [riga] = await q("select token_hash, extract(epoch from expires_at - created_at)::int as durata from core.app_sessions where app_id = 'arena'");
t("nel database c'e' l'hash, non il token", riga.token_hash === sha(tokenDi(cookie.arena)) && tokenDi(cookie.arena).length === 64);
t("durata fissata dal database: 8 ore", riga.durata === 8 * 3600);
t("nessuna chiave privilegiata nelle chiamate delle app", chiamate.every((c) => c.apikey === PUBBLICA && !c.auth.includes(SERVICE)));
const idee = await chiedi(A, "arena");
t("codice di 256 bit, nel database solo l'hash, associato a utente e accesso Hub",
  /^[0-9a-f]{64}$/.test(idee.code) && (await q("select 1 from core.passaggi where hash_codice = $1 and profilo_id = $2 and sessione_hub = $3 and sfida = $4", [sha(idee.code), A, (await hub(A)).sid, sha(idee.v)])).length === 1);

// ---------- A chiede il codice, B prova a usarlo
let c = await chiedi(A, "arena"), n0 = await righe();
t("link di A nel browser di B (altro verificatore): rifiutato", (await post("arena", c.code, casuale())).status === 401 && (await righe()) === n0);
t("dopo il tentativo sbagliato il codice e' bruciato anche per il vero verificatore", (await post("arena", c.code, c.v)).status === 401);
c = await chiedi(A, "arena");
t("codice senza verificatore: rifiutato da app e funzione di scambio", (await post("arena", c.code)).status === 400 && (await scambio({ code: c.code, app: "arena" })) === 400);
t("chiamata diretta allo scambio con verificatore altrui: rifiutata", (await scambio({ code: c.code, app: "arena", verificatore: casuale() })) === 401);
c = await chiedi(A, "arena");
// ---------- chiamate dirette a Supabase, senza passare dal server dell'app
let n1 = await contatori();
t("scambio diretto senza chiave o con chiave inventata: 401", (await scambio({ code: c.code, app: "arena", verificatore: c.v }, null)) === 401 && (await scambio({ code: c.code, app: "arena", verificatore: c.v }, casuale(), "198.51.100.1")) === 401);
t("le chiamate dirette non bruciano il codice e non scrivono nulla", (await contatori()) === n1 && (await q("select 1 from core.passaggi where hash_codice = $1 and usato_il is null", [sha(c.code)])).length === 1);
t("lo stesso codice, dal server dell'app, funziona ancora", (await post("arena", c.code, c.v)).status === 200);
const vero = tokenDi((await entraCompleto(A, "arena")).cookie);
n1 = await contatori();
t("validazione diretta di un token VERO senza la chiave: sempre false, nessuna scrittura",
  (await controlla(vero, "arena", null)) === false && (await controlla(vero, "arena", casuale())) === false && (await contatori()) === n1);
t("con la chiave del server lo stesso token e' valido", (await controlla(vero, "arena")) === true);
c = await chiedi(A, "arena");
t("la vecchia passaggio_consuma a 2 argomenti non accetta piu' nulla", (await rpcRest(null, "passaggio_consuma", { p_hash: sha(c.code), p_app: "arena" }, "service_role")) === null);
const legacy = casuale();
await q("select public.passaggio_crea($1, $2, 'arena')", [sha(legacy), A]);
t("codice senza associazione (vecchio formato): mai accettato", (await scambio({ code: legacy, app: "arena", verificatore: casuale() })) === 401);
t("service_role non crea piu' codici con la vecchia funzione", /permission denied/.test(await diretto("service_role", null, "select public.passaggio_crea('x',$1,'arena')", [A])));
c = await chiedi(A, "arena");
await consuma(c.code, "arena", c.v);
t("B autenticato non apre una sessione con codice e verificatore di A (controllo nel database)",
  /Passaggio non valido/.test(await diretto("authenticated", jB, "select public.sessione_apri($1,'arena',$2)", [c.code, c.v])));
t("A senza il verificatore giusto non apre la sessione", /Passaggio non valido/.test(await diretto("authenticated", await hub(A), "select public.sessione_apri($1,'arena',$2)", [c.code, casuale()])));
t("A con codice e verificatore: una sola sessione",
  (await diretto("authenticated", await hub(A), "select public.sessione_apri($1,'arena',$2)", [c.code, c.v])) === "" &&
  /Passaggio non valido/.test(await diretto("authenticated", await hub(A), "select public.sessione_apri($1,'arena',$2)", [c.code, c.v])));

// ---------- /verify nel browser: il server non verifica, il cookie nasce solo dopo la verifica
for (const app of nomi) {
  const x = await chiedi(A, app), prima = await righe(), nv = verifiche;
  const r1 = await passo(app, x.code, x.v), corpo = await r1.json();
  t(`${app}: primo passo restituisce solo il token di verifica, senza cookie, senza sessione e senza /verify dal server`,
    r1.status === 200 && Object.keys(corpo).sort().join() === "token_hash,type" && !r1.headers.get("set-cookie") && r1.headers.get("cache-control") === "no-store" && (await righe()) === prima && verifiche === nv);
  const altroB = await passo(app, x.code, x.v, token(await hub(B)));
  const falso = await passo(app, x.code, x.v, "non-un-token");
  t(`${app}: token di B o inventato non apre la sessione col codice di A`, altroB.status === 403 && falso.status === 403 && !altroB.headers.get("set-cookie") && (await righe()) === prima);
  t(`${app}: il codice resta valido per il proprietario dopo i tentativi altrui`, (await passo(app, x.code, x.v, token(await hub(A)))).status === 200);
}
c = await chiedi(A, "arena");
t("secondo passo senza aver consumato il codice: rifiutato", (await passo("arena", c.code, c.v, token(await hub(A)))).status === 403);
const attesa = (code: string, min: number) => q(`update core.passaggi set usato_il = now() - make_interval(mins => $2) where hash_codice = $1`, [sha(code), min]);
c = await chiedi(A, "arena"); await passo("arena", c.code, c.v); await attesa(c.code, 9);
t("verifica riuscita dopo 9 minuti di coda: la sessione si apre", (await passo("arena", c.code, c.v, token(await hub(A)))).status === 200);
c = await chiedi(A, "arena"); await passo("arena", c.code, c.v); await attesa(c.code, 11);
t("oltre 10 minuti: rifiutata", (await passo("arena", c.code, c.v, token(await hub(A)))).status === 403);
c = await chiedi(A, "arena"); await passo("arena", c.code, c.v);
const jPrima = await hub(A);
await q("update core.profili set sospeso = true where id = $1", [A]);
t("sospeso tra i due passi: nessuna sessione", (await passo("arena", c.code, c.v, token(await login(A)))).status === 403);
await q("update core.profili set sospeso = false where id = $1", [A]);
c = await chiedi(A, "arena"); await passo("arena", c.code, c.v);
await q("insert into auth.one_time_tokens (user_id, token_hash) values ($1, 'in-attesa'), ($2, 'di-B')", [A, B]);
await q("select public.revoca_tutto($1, 'prova')", [A]);
t("revoca tra i due passi: nessuna sessione, neppure con un nuovo accesso", (await passo("arena", c.code, c.v, token(await login(A)))).status === 403 && (await passo("arena", c.code, c.v, token(jPrima))).status === 403);
t("la revoca annulla il token di verifica non ancora usato (solo dell'utente)", (await q("select token_hash from auth.one_time_tokens")).map((x) => x.token_hash).join() === "di-B");

c = await chiedi(A, "audio"); await passo("audio", c.code, c.v);
const suoVecchio = await login(A), diB = await login(B);
t("riuso: l'accesso di un altro utente non vale sul codice di A", (await passo("audio", c.code, c.v, token(diB))).status === 403);
await q("delete from auth.sessions where id = $1", [suoVecchio.sid]);
t("riuso: un accesso revocato dello stesso utente non vale", (await passo("audio", c.code, c.v, token(suoVecchio))).status === 403);
t("riuso: un accesso ancora attivo dello stesso utente apre la sessione", (await passo("audio", c.code, c.v, token(await login(A)))).status === 200);

// ---------- scaduto, usato, superato
c = await chiedi(A, "arena");
t("primo uso del codice: accettato", (await post("arena", c.code, c.v)).status === 200);
t("codice gia' usato: rifiutato", (await post("arena", c.code, c.v)).status === 401);
c = await chiedi(A, "arena");
await q("update core.passaggi set scade_il = now() - interval '1 second' where hash_codice = $1", [sha(c.code)]);
t("codice scaduto: rifiutato", (await post("arena", c.code, c.v)).status === 401);
const [dur] = await q("select extract(epoch from scade_il - creato_il + interval '2 hours')::int s from core.passaggi where hash_codice = $1", [sha((await chiedi(A, "audio")).code)]);
t("validita' del codice: circa 60 secondi", dur.s - 7200 <= 61, String(dur.s - 7200));
const vecchio = await chiedi(A, "arena"), nuovo = await chiedi(A, "arena");
t("un nuovo codice annulla il precedente", (await post("arena", vecchio.code, vecchio.v)).status === 401 && (await post("arena", nuovo.code, nuovo.v)).status === 200);
c = await chiedi(A, "arena");
await q("delete from auth.sessions where id = $1", [(await hub(A)).sid]);
t("logout dall'Hub prima dell'uso: codice rifiutato", (await post("arena", c.code, c.v)).status === 401);

// ---------- accesso incrociato alle app
let incroci = 0;
for (const da of nomi) for (const a of nomi) {
  if (da === a) continue;
  const x = await chiedi(B, da);
  if ((await post(a, x.code, x.v)).status !== 401) incroci++;
}
t("codice di un'app rifiutato dalle altre (12 coppie)", incroci === 0);
for (const da of nomi) for (const a of nomi) {
  if (da === a) continue;
  const falso = "cav_sess=" + (await firma({ app: a, tok: tokenDi(cookie[da]), exp: Math.floor(Date.now() / 1000) + 600 }, SEGRETO));
  if ((await dentro(a, cookie[da])) || (await dentro(a, falso))) incroci++;
}
t("cookie di un'app rifiutato dalle altre, anche rifirmato (12 coppie)", incroci === 0);
const quinta = await diretto("authenticated", await hub(B), "select public.passaggio_richiedi('hub', repeat('a',64))");
t("nessun codice per destinazioni non previste (l'Hub non e' una destinazione)", /Richiesta non valida/.test(quinta));

// ---------- chi puo' chiedere un codice
const nega = async (uid: string) => /Non autorizzato|revocato/.test(await diretto("authenticated", await hub(uid), "select public.passaggio_richiedi('arena', repeat('a',64))"));
t("senza classe/sezione: nessun codice", await nega(INCOMPLETO));
t("mail non istituzionale: nessun codice", await nega(ESTERNO));
t("impronta assente o malformata: nessun codice", /Richiesta non valida/.test(await diretto("authenticated", await hub(B), "select public.passaggio_richiedi('arena', null)")) && /Richiesta non valida/.test(await diretto("authenticated", await hub(B), "select public.passaggio_richiedi('arena', 'abc')")));

// ---------- cookie e sessioni non validi
const conCookie = async (p: Record<string, unknown>, s = SEGRETO) => "cav_sess=" + (await firma(p, s));
const domani = Math.floor(Date.now() / 1000) + 600;
cookie.arena = (await entraCompleto(A, "arena")).cookie;
t("sessione inesistente negata (cookie ben firmato)", !(await dentro("arena", await conCookie({ app: "arena", tok: "f".repeat(64), exp: domani }))));
t("token vero ma firma di un altro segreto: negato", !(await dentro("arena", await conCookie({ app: "arena", tok: tokenDi(cookie.arena), exp: domani }, "altro"))));
t("cookie illeggibile: negato senza errori", !(await dentro("arena", "cav_sess=!!!.!!!")));
t("cookie scaduto: negato", !(await dentro("arena", await conCookie({ app: "arena", tok: tokenDi(cookie.arena), exp: 1 }))));
guasto = true;
t("database irraggiungibile: accesso negato", !(await dentro("arena", cookie.arena)));
guasto = false;
const au = (await entraCompleto(A, "audio")).cookie;
await q("update core.app_sessions set expires_at = now() - interval '1 second' where app_id = 'audio'");
t("sessione scaduta nel database: negata", !(await dentro("audio", au)));

// ---------- logout
const a1 = await entraCompleto(A, "arena"), b1 = await entraCompleto(B, "arena");
let r = await esci("arena", a1.cookie, b1.jwt);
t("B con il cookie di A non revoca la sessione di A", (await r.json()).revocata === false && (await dentro("arena", a1.cookie)));
r = await esci("arena", a1.cookie, null);
t("logout senza identita': cancella il cookie ma non revoca", (r.headers.get("set-cookie") ?? "").includes("Max-Age=0") && (await dentro("arena", a1.cookie)));
r = await esci("arena", a1.cookie, a1.jwt);
t("il proprietario fa logout: sessione revocata", (await r.json()).revocata === true && !(await dentro("arena", a1.cookie)));
const a2 = await entraCompleto(A, "classics");
await q("delete from auth.sessions where id = $1", [a2.jwt!.sid]);
t("chiusa la sessione di accesso: cade anche il cookie dell'app", !(await dentro("classics", a2.cookie)));
const a3 = await entraCompleto(A, "materials");
await rpcRest(await hub(A), "logout_globale", {});
t("logout dall'Hub: app di A chiuse, B resta", !(await dentro("materials", a3.cookie)) && (await dentro("arena", b1.cookie)));

// ---------- pagina gia' aperta: lettura, scrittura, file, funzioni
const leggi = (j: Jwt) => api(j, "select count(*)::int n from public.note").then((x: any) => x.rows[0].n);
const scrivi = (j: Jwt) => api(j, "insert into public.note (owner, testo) values ($1, 'nuova')", [j!.sub]);
const soloRls = (j: Jwt, sql: string) => come("authenticated", j, async () => (await db.query(sql) as any));
const aperta = await entraCompleto(A, "materials");
t("prima della revoca: legge, scrive, vede il file, usa la Edge Function",
  (await leggi(aperta.jwt)) === 1 && (await errore(() => scrivi(aperta.jwt))) === "" && (await soloRls(aperta.jwt, "select 1 from storage.objects")).rows.length === 1 && !!(await edge(aperta.jwt!)));
t("studente non usa la revoca amministrativa", /Non autorizzato/.test(await diretto("authenticated", await hub(B), "select public.sessioni_revoca_admin($1)", [A])));
const jAdm = await hub(ADMIN);
t("admin senza sblocco del centro: rifiutato", /Non autorizzato/.test(await diretto("authenticated", jAdm, "select public.sessioni_revoca_admin($1)", [A])));
await q("insert into core.admin_sblocchi (user_id, scade_il) values ($1, now() + interval '10 minutes')", [ADMIN]);
const pendente = await chiedi(A, "arena");
const revocate = await rpcRest(jAdm, "sessioni_revoca_admin", { p_user: A });
t("admin sbloccato revoca A (pagina di A aperta)", revocate >= 1 && !(await dentro("materials", aperta.cookie)), `sessioni app ${revocate}`);
t("revoca registrata", (await q("select 1 from core.admin_registro where azione = 'revoca_sessioni'")).length === 1);
const quante = (await q("select count(*)::int n from public.note"))[0].n;
t("stesso token dopo la revoca: lettura negata dalla Data API", /PT403/.test(await errore(() => leggi(aperta.jwt))));
t("stesso token dopo la revoca: scrittura negata dalla Data API", /PT403/.test(await errore(() => scrivi(aperta.jwt))) && (await q("select count(*)::int n from public.note"))[0].n === quante);
t("anche la sola RLS nega lettura", (await soloRls(aperta.jwt, "select * from public.note")).rows.length === 0);
t("anche la sola RLS nega scrittura", /row-level security/.test(await diretto("authenticated", aperta.jwt, "insert into public.note (owner, testo) values ($1,'x')", [A])));
t("anche la sola RLS nega modifica e cancellazione", (await soloRls(aperta.jwt, "update public.note set testo='x'")).affectedRows === 0 && (await soloRls(aperta.jwt, "delete from public.note")).affectedRows === 0);
t("Storage (solo RLS): file non piu' visibile", (await soloRls(aperta.jwt, "select * from storage.objects")).rows.length === 0);
t("funzione che ignora la RLS: bloccata dal controllo per richiesta", /PT403/.test(await errore(() => rpcRest(aperta.jwt, "note_conta_tutte", {}))));
t("Edge Function: utente() nega anche se Auth rispondesse ancora ok", (await edge(aperta.jwt!)) === null);
t("codice pendente al momento della revoca: rifiutato", (await post("arena", pendente.code, pendente.v)).status === 401);
t("lo stato spiega la revoca", (await rpcRest(aperta.jwt, "stato_accesso", {})) === "revocato");
t("B non e' toccato", (await leggi(b1.jwt)) === 1 && (await dentro("arena", b1.cookie)));
t("dopo una revoca (non sospensione) un nuovo login funziona", !!(await entraCompleto(A, "arena")).cookie);

// ---------- sospensione con token ancora valido
const bAperta = await entraCompleto(B, "materials");
await q("update core.profili set sospeso = true where id = $1", [B]);
t("sospensione: sessioni di accesso e delle app chiuse dal trigger", (await q("select 1 from auth.sessions where user_id = $1", [B])).length === 0 && !(await dentro("materials", bAperta.cookie)) && !(await dentro("arena", b1.cookie)));
// token con sessione ancora presente (nuovo login di un sospeso): conta lo stato aggiornato del profilo
const sosp = await login(B);
t("sospeso con token valido: lettura e scrittura negate", /PT403/.test(await errore(() => leggi(sosp))) && /PT403/.test(await errore(() => scrivi(sosp))));
t("sospeso con token valido: negato anche dalla sola RLS e da Storage", (await soloRls(sosp, "select * from public.note")).rows.length === 0 && (await soloRls(sosp, "select * from storage.objects")).rows.length === 0);
t("sospeso: niente RPC, Edge Function o codice", /PT403/.test(await errore(() => rpcRest(sosp, "note_conta_tutte", {}))) && (await edge(sosp)) === null && /Non autorizzato/.test(await diretto("authenticated", sosp, "select public.passaggio_richiedi('arena', repeat('a',64))")));
t("sospeso: puo' solo sapere perche' e uscire", (await rpcRest(sosp, "stato_accesso", {})) === "sospeso" && (await errore(() => rpcRest(sosp, "logout_globale", {}))) === "");
await q("update core.profili set sospeso = false where id = $1", [B]);
t("riattivato: il nuovo accesso torna a funzionare", (await leggi(await login(B))) === 1);

// ---------- limiti e abusi
const chiediDiretto = (j: Jwt) => errore(() => rpcRest(j, "passaggio_richiedi", { p_app: "arena", p_sfida: sha(casuale()) }));
await invecchia();
const jl = await hub(A);
const esiti: string[] = [];
for (let i = 0; i < 12; i++) esiti.push(await chiediDiretto(jl));
t("codici: massimo 8 al minuto per utente, poi 429", esiti.filter((e) => e === "").length === 8 && esiti.slice(8).every((e) => e.startsWith("PT429")));
t("il limite di A non blocca altri utenti", (await chiediDiretto(await hub(B))) === "");
await invecchia();
await q("insert into core.passaggi (hash_codice, profilo_id, app, creato_il) select 'ora' || g, $1, 'arena', now() - interval '10 minutes' from generate_series(1, 40) g", [A]);
t("codici: massimo 40 all'ora", (await chiediDiretto(jl)).startsWith("PT429"));
await invecchia();
await q("insert into core.app_sessions (user_id, app_id, expires_at) select $1, 'arena', now() from generate_series(1, 30)", [ADMIN]);
t("sessioni: oltre 30 in un'ora rifiutate", (await entraCompleto(ADMIN, "arena")).cookie === "");
// scambio: tentativi falliti per indirizzo
await finestraLibera();
n0 = await righe();
const stati: number[] = [];
for (let k = 0; k < 100; k++) stati.push(await scambio({ code: casuale(), app: "arena", verificatore: casuale() }));
t("100 codici inventati dallo stesso IP: nessuno accettato, nessuna sessione", stati.every((x) => x === 401 || x === 429) && (await righe()) === n0);
t("i primi 30 falliti rispondono 401, dal 31esimo 429", stati.slice(0, 30).every((x) => x === 401) && stati.slice(30).every((x) => x === 429));
t("il limite e' per indirizzo: un altro IP non ne risente", (await scambio({ code: casuale(), app: "arena", verificatore: casuale() }, CHIAVE, "198.51.100.7")) === 401);
const compagno = await chiedi(B, "arena");
t("classe sullo stesso IP: un codice giusto passa anche mentre l'IP e' oltre il limite", (await post("arena", compagno.code, compagno.v)).status === 200);
t("il server dell'app riporta il 429 al browser", (await post("arena", "inventato", casuale())).status === 429);
t("nei contatori c'e' l'hash dell'IP, non l'IP", (await q("select 1 from core.limiti where chiave like '%203.0.113%'")).length === 0);

// validazione: frequenza per sessione
await finestraLibera();
const s1 = await entraCompleto(B, "audio"), s2 = await entraCompleto(B, "audio");
const giri: boolean[] = [];
for (let k = 0; k < 60; k++) giri.push(await dentro("audio", s1.cookie));
const oltre = await pagina("audio", s1.cookie);
t("60 controlli al minuto per sessione, poi il blocco risponde 429", giri.every(Boolean) && oltre !== "dentro" && oltre.status === 429 && oltre.headers.get("retry-after") === "60");
t("le altre sessioni (anche dello stesso utente) continuano", await dentro("audio", s2.cookie));
t("anche la chiamata diretta con la chiave e' limitata", /PT429/.test(await errore(() => controlla(tokenDi(s1.cookie), "audio"))));
await q("update core.limiti set finestra = finestra - interval '2 hours'");
t("passata la finestra la sessione torna valida", await dentro("audio", s1.cookie));
t("i contatori vecchi vengono eliminati", (await q("select 1 from core.limiti where finestra < now() - interval '1 hour'")).length === 0);
t("validazione con token inventati o malformati: solo false", (await controlla(casuale(), "arena")) === false && (await controlla("x".repeat(5000), "arena")) === false && (await controlla(null, "arena")) === false);

// configurazione mancante: si chiude, non si apre
delete process.env.CAV_SERVER_KEY;
const senzaK = await chiedi(B, "arena");
t("senza CAV_SERVER_KEY su Netlify: nessun ingresso", (await post("arena", senzaK.code, senzaK.v)).status === 500 && !(await dentro("audio", s2.cookie)));
process.env.CAV_SERVER_KEY = CHIAVE;
await q("delete from core.chiave_server");
t("senza l'hash nel database: nessun ingresso", (await post("arena", senzaK.code, senzaK.v)).status === 401 && !(await dentro("audio", s2.cookie)));
await q("insert into core.chiave_server (hash) values ($1)", [sha(CHIAVE)]);

// ---------- rotazione e revoca di CAV_SERVER_KEY
const NUOVA = casuale();
await q("insert into core.chiave_server (hash, creata_il) values ($1, now() + interval '1 second')", [sha(NUOVA)]);
const conChiave = async (k: string) => { process.env.CAV_SERVER_KEY = k; const e = await entraCompleto(B, "audio"); return !!e.cookie && (await dentro("audio", e.cookie)); };
await finestraLibera();
t("rotazione: durante il cambio valgono la chiave vecchia e la nuova", (await conChiave(CHIAVE)) && (await conChiave(NUOVA)));
await q("delete from core.chiave_server where creata_il < (select max(creata_il) from core.chiave_server)");
t("revoca della vecchia: non apre ne' valida piu' nulla, la nuova si'", !(await conChiave(CHIAVE)) && (await conChiave(NUOVA)));
process.env.CAV_SERVER_KEY = CHIAVE;
await q("delete from core.chiave_server");
await q("insert into core.chiave_server (hash) values ($1)", [sha(CHIAVE)]);

// ---------- errori del servizio di scambio
const veroScambia = scambia;
for (const [stato, atteso] of [[500, 503], [503, 503], [401, 401], [429, 429]] as const) {
  scambia = async () => new Response("{}", { status: stato });
  t(`scambio che risponde ${stato}: il server dell'app risponde ${atteso} senza cookie`, await (async () => { const r = await passo("arena", "x", casuale()); return r.status === atteso && !r.headers.get("set-cookie"); })());
}
scambia = veroScambia;

// ---------- pagina di ingresso (JavaScript vero del blocco)
for (const app of nomi) {
  const js = await (await APPS[app][1](new Request("https://x/cav-accesso.js"), {}))!.text();
  type Piano = { scambio?: number; verifica?: number[]; apri?: number[]; retryAfter?: number; giaDentro?: "stesso" | "altro" };
  const ingresso = async (hash: string, piano: Piano = {}, memoria: Record<string, string> = {}, ricaricaDopo = 0) => {
    const log: string[] = [], inviati: { url: string; auth: string; corpo: any }[] = [], attese: number[] = [], archiviati: string[] = [];
    let ora = 1_000_000;
    const location = { hash, pathname: "/", search: "", replace: (u: string) => log.push("vai " + u) };
    const sessionStorage = { getItem: (k: string) => memoria[k] ?? null, setItem: (k: string, v: string) => { memoria[k] = v; archiviati.push(k + "=" + v); }, removeItem: (k: string) => { delete memoria[k]; } };
    const locale = { getItem: () => piano.giaDentro ? JSON.stringify({ access_token: "vecchio", refresh_token: "r0", expires_at: ora / 1000 + 3000 }) : null };
    const pagina = { m: { textContent: "" }, h: { hidden: true } };
    const code = { verifica: [...(piano.verifica ?? [200])], apri: [...(piano.apri ?? [200])] };
    const prossimo = (l: number[]) => (l.length > 1 ? l.shift()! : l[0]);
    const finto = async (url: string, i: RequestInit) => {
      const auth = new Headers(i.headers).get("authorization") ?? "";
      inviati.push({ url, auth, corpo: i.body ? JSON.parse(String(i.body)) : null });
      if (url.includes("/auth/v1/logout")) return new Response(null, { status: 204 });
      if (url.includes("/auth/v1/verify")) return new Response('{"access_token":"a","refresh_token":"r"}', { status: prossimo(code.verifica), headers: piano.retryAfter ? { "retry-after": String(piano.retryAfter) } : {} });
      if (auth === "Bearer vecchio") return new Response("{}", { status: piano.giaDentro === "stesso" ? 200 : 403 });
      if (auth) return new Response('{"ok":true}', { status: prossimo(code.apri) });
      return new Response('{"token_hash":"TH","type":"magiclink"}', { status: piano.scambio ?? 200 });
    };
    // ricaricaDopo = n: alla n-esima attesa la pagina "muore" (il timer non scatta), come un ricaricamento
    const orologio = (f: () => void, ms: number) => { attese.push(ms / 1000); if (attese.length === ricaricaDopo) return; ora += ms; queueMicrotask(f); };
    const fine = new Function("location", "history", "sessionStorage", "localStorage", "fetch", "document", "setTimeout", "Date", "return " + js.trim())(location, { replaceState() {} }, sessionStorage, locale, finto, { getElementById: (id: "m" | "h") => pagina[id] }, orologio, { now: () => ora });
    if (ricaricaDopo) for (let k = 0; k < 50; k++) await new Promise((r) => setImmediate(r)); else await fine;
    const dei = (x: string) => inviati.filter((r) => r.url.includes(x));
    return { log: log.join(";"), memoria, inviati, attese, archiviati, pagina, verifiche: dei("/auth/v1/verify"), uscite: dei("/auth/v1/logout"), server: dei("/.netlify/") };
  };
  const V = () => ({ cav_verifica: "v1" });
  const senza = await ingresso("");
  t(`${app}: senza codice crea il verificatore e manda all'Hub solo l'impronta`, /^[0-9a-f]{64}$/.test(senza.memoria.cav_verifica) && senza.log === `vai https://cav-hub.netlify.app/?app=${app}&sfida=${sha(senza.memoria.cav_verifica)}`);
  const con = await ingresso("#code=abc", {}, V());
  t(`${app}: con codice e verificatore entra e nella scheda resta solo il passaggio all'app`, con.log === "vai /" && con.server[0].corpo.verificatore === "v1" && Object.keys(con.memoria).join() === "cav_passaggio");
  t(`${app}: ordine scambio, verifica dal browser, apertura con il token dell'utente`,
    con.inviati.length === 3 && con.server[0].auth === "" && con.verifiche[0].corpo.token_hash === "TH" && con.verifiche[0].auth === "" && con.server[1].auth === "Bearer a" && !con.inviati.some((r) => r.url.includes("TH") || r.url.includes("abc")));
  t(`${app}: nessun registro e nessuna scrittura in localStorage`, !/localStorage\.(setItem|removeItem)|console\./.test(js));
  t(`${app}: il token di verifica sta solo nel passaggio in corso della scheda`, con.archiviati.filter((v) => v.includes("TH")).every((v) => v.startsWith("cav_attesa=")));
  const html = (await APPS[app][1](new Request("https://x/", { headers: { accept: "text/html" } }), {}))!;
  t(`${app}: la pagina di ingresso puo' collegarsi solo a se stessa e a Supabase`, html.headers.get("content-security-policy")!.includes("connect-src 'self' https://leiulwaaexzixkiemamq.supabase.co;"));
  const copiato = await ingresso("#code=abc");
  t(`${app}: link copiato in un altro browser: nessuna richiesta`, copiato.inviati.length === 0 && copiato.log === "vai https://cav-hub.netlify.app");
  t(`${app}: codice rifiutato (401) o cookie non accettato: niente giri`, (await ingresso("#code=abc", { scambio: 401 }, V())).log === "vai https://cav-hub.netlify.app" && (await ingresso("", {}, { cav_passaggio: "x" })).log === "vai https://cav-hub.netlify.app");
  for (const st of [429, 503]) {
    const e = await ingresso("#code=abc", { scambio: st }, V());
    t(`${app}: scambio ${st}: messaggio e link, nessun rinvio e nessun tentativo ripetuto`, e.log === "" && !e.pagina.h.hidden && e.inviati.length === 1 && !e.memoria.cav_attesa);
  }
  const poi = await ingresso("#code=abc", { verifica: [429, 429, 500, 200] }, V());
  t(`${app}: dopo 429 e 500 riprova con lo stesso token, senza rifare lo scambio, con attese crescenti`,
    poi.log === "vai /" && poi.verifiche.length === 4 && poi.server.filter((r) => !r.auth).length === 1 && poi.attese.length === 3 && poi.attese[0] >= 4 && poi.attese[0] <= 12 && poi.attese[2] >= 15 && poi.verifiche.every((v) => v.corpo.token_hash === "TH"));
  const ra = await ingresso("#code=abc", { verifica: [429, 200], retryAfter: 100 }, V());
  t(`${app}: Retry-After rispettato`, ra.log === "vai /" && ra.attese[0] >= 100);
  const mai = await ingresso("#code=abc", { verifica: [429] }, V());
  const totale = mai.attese.reduce((a, b) => a + b, 0);
  t(`${app}: 429 continuo: al massimo 20 tentativi in meno di 9 minuti, poi messaggio e link, nessun rinvio automatico`,
    mai.verifiche.length <= 20 && mai.verifiche.length >= 8 && totale < 540 && totale > 400 && mai.log === "" && !mai.pagina.h.hidden && /Troppi accessi/.test(mai.pagina.m.textContent) && !mai.memoria.cav_passaggio && !mai.memoria.cav_attesa && mai.server.length === 1, `${mai.verifiche.length} tentativi, ${Math.round(totale)} s`);
  const meta = await ingresso("#code=abc", { verifica: [429] }, V(), 2);
  t(`${app}: durante l'attesa la scheda conserva il passaggio e lo dice`, !!meta.memoria.cav_attesa && /Sei in coda/.test(meta.pagina.m.textContent) && meta.log === "");
  const ripresa = await ingresso("", {}, { ...meta.memoria });
  t(`${app}: pagina ricaricata durante l'attesa: riprende senza nuovo codice e senza nuovo scambio`, ripresa.log === "vai /" && ripresa.verifiche[0].corpo.token_hash === "TH" && ripresa.server.length === 1 && ripresa.server[0].auth === "Bearer a" && !ripresa.memoria.cav_attesa);
  const stantio = await ingresso("", {}, { cav_attesa: JSON.stringify({ code: "c", verificatore: "v", token_hash: "TH", fine: 1, n: 1 }) });
  t(`${app}: passaggio scaduto trovato nella scheda: scartato, si chiede un codice nuovo`, !stantio.memoria.cav_attesa && stantio.verifiche.length === 0 && stantio.log.includes("&sfida="));
  const superato = await ingresso("#code=abc", { verifica: [429, 403] }, V());
  t(`${app}: token annullato mentre era in coda: messaggio chiaro, nessun rinvio automatico`, superato.log === "" && /non è più valido/.test(superato.pagina.m.textContent) && superato.verifiche.length === 2);
  const rotto = await ingresso("#code=abc", { verifica: [403] }, V());
  t(`${app}: token rifiutato subito da Auth: un solo tentativo`, rotto.verifiche.length === 1 && rotto.log === "vai https://cav-hub.netlify.app");
  const no = await ingresso("#code=abc", { apri: [403] }, V());
  t(`${app}: sessione negata dopo la verifica: accesso Auth appena creato chiuso, token non consegnati all'app`, no.uscite.length === 1 && no.uscite[0].auth === "Bearer a" && !no.memoria.cav_passaggio && !no.memoria.cav_attesa && no.log === "vai https://cav-hub.netlify.app");
  const torna = await ingresso("#code=abc", { apri: [503, 429, 200] }, V());
  t(`${app}: errore temporaneo all'apertura: riprova senza rifare la verifica`, torna.log === "vai /" && torna.verifiche.length === 1 && torna.uscite.length === 0);
  const ko500 = await ingresso("#code=abc", { apri: [500] }, V());
  t(`${app}: apertura che non torna mai disponibile: accesso Auth chiuso e messaggio`, ko500.uscite.length === 1 && !ko500.pagina.h.hidden && ko500.log === "");
  const gia = await ingresso("#code=abc", { giaDentro: "stesso" }, V());
  t(`${app}: accesso dello stesso utente gia' presente nell'app: nessuna verifica`, gia.log === "vai /" && gia.verifiche.length === 0 && gia.memoria.cav_passaggio.includes("vecchio") && gia.uscite.length === 0);
  const altrui = await ingresso("#code=abc", { giaDentro: "altro" }, V());
  t(`${app}: accesso presente di un altro utente: rifiutato dal server, si verifica e non si usa il suo`, altrui.log === "vai /" && altrui.verifiche.length === 1 && !altrui.memoria.cav_passaggio.includes("vecchio") && altrui.uscite.length === 0);
}

// ---------- revisione finale: dominio della scuola deciso dal database
const UNO = ID(11), DUE = ID(12);
const inserisci = (id: string, email: string) => errore(() => db.query("insert into auth.users (id, email) values ($1, $2)", [id, email]));
t("registrazione con mail esterna rifiutata dal database", /42501/.test(await inserisci(ID(10), "x@gmail.com")));
t("dominio simile rifiutato (@lcavour.it.evil.com)", /42501/.test(await inserisci(ID(10), "x@lcavour.it.evil.com")));
t("registrazione con mail della scuola accettata, anche maiuscola", (await inserisci(UNO, "Nuovo@LCavour.it")) === "");
t("cambio email verso l'esterno rifiutato (richiesta e conferma)",
  /42501/.test(await errore(() => db.query("update auth.users set email_change = 'x@gmail.com' where id = $1", [UNO]))) &&
  /42501/.test(await errore(() => db.query("update auth.users set email = 'x@gmail.com' where id = $1", [UNO]))));
t("altri aggiornamenti di un vecchio account esterno non si rompono", (await errore(() => db.query("update auth.users set email_confirmed_at = now(), email = email where id = $1", [ESTERNO]))) === "");
const jEst = await login(ESTERNO);
t("account esterno gia' esistente: nessun dato dalle API", /PT403/.test(await errore(() => api(jEst, "select * from public.note"))));
await inserisci(DUE, "due@lcavour.it");
await q("update auth.users set email_confirmed_at = null where id = $1", [DUE]);
t("mail non confermata: nessun dato dalle API", /PT403/.test(await errore(async () => api(await login(DUE), "select * from public.note"))));
await q("delete from auth.users where id in ($1, $2)", [UNO, DUE]);

// ---------- Materials: l'autore non puo' falsare i dati tecnici
const jm = await login(B);
t("scheda: titolo e moderazione modificabili", (await diretto("authenticated", jm, "update public.materiali_materiali set titolo = 'n', nascosto = true")) === "");
for (const col of ["dimensione = 1", "mime = 'x'", "download_count = 999"])
  t(`scheda: ${col.split(" ")[0]} non modificabile dal browser`, /42501/.test(await diretto("authenticated", jm, `update public.materiali_materiali set ${col}`)));

// ---------- quota AI: prenotazione atomica
const prenota = async (max: number) => (await q("select public.ai_prenota($1, 'arena', $2) v", [B, max]))[0].v;
const p1 = await prenota(3), p2 = await prenota(3), p3 = await prenota(3), p4 = await prenota(3);
t("quota AI: tre prenotazioni, la quarta rifiutata", !!p1 && !!p2 && !!p3 && p4 === null);
await q("select public.ai_concludi($1, 'GROQ', null, 'ok')", [p1]);
t("quota AI: esito registrato sulla stessa riga", (await q("select count(*)::int n, count(*) filter (where esito = 'ok' and provider = 'GROQ')::int k from ai.utilizzo"))[0].n === 3 && (await q("select esito from ai.utilizzo where id = $1", [p1]))[0].esito === "ok");
t("quota AI: non chiamabile dal browser", /42501/.test(await diretto("authenticated", jm, "select public.ai_prenota(null, 'arena', 100)")) && /42501/.test(await diretto("anon", null, "select public.ai_concludi(1, null, null, 'ok')")));

// ---------- richiesta AI: il testo ha un tetto, le foto un tetto a parte
const { leggiRichiesta } = await import("../../supabase/functions/ai/valida.ts");
const foto = (n: number, peso = 400_000) => JSON.stringify({ app: "arena", messages: [{ role: "user", content: [{ type: "text", text: "trascrivi" },
  ...Array.from({ length: n }, () => ({ type: "image_url", image_url: { url: "data:image/jpeg;base64," + "A".repeat(peso) } }))] }] });
t("foto di appunti accettate (1 e 8)", !!leggiRichiesta(foto(1)).richiesta && !!leggiRichiesta(foto(8, 1_100_000)).richiesta);
t("troppe foto o foto enorme rifiutate", leggiRichiesta(foto(9, 100)).errore === "bad_request" && leggiRichiesta(foto(1, 3_600_000)).errore === "bad_request");
t("testo oltre 60.000 caratteri ancora rifiutato", leggiRichiesta(JSON.stringify({ app: "arena", messages: Array.from({ length: 6 }, () => ({ role: "user", content: "a".repeat(11_000) })) })).errore === "too_large");

// ---------- file di verifica: ZIP64 malformato non blocca, intestazioni e integrita' presenti
const { verificaBytes } = await import("../../supabase/functions/_shared/formati.ts");
const zip64 = new Uint8Array(98); zip64.set([0x50, 0x4b, 0x03, 0x04]); zip64.set([0x50, 0x4b, 0x05, 0x06], 76); zip64.fill(0xff, 84, 96);
const inizio = Date.now(), vz = verificaBytes("x.docx", zip64);
t("docx con indice ZIP malformato: rifiutato subito", vz.ok === false && Date.now() - inizio < 1000);
const fileDi = (f: string) => readFileSync(`../${f}`, "utf8");
t("niente incorniciamento su tutte le app", ["hub/_headers", "arena-sito/netlify.toml", "app-audio/netlify.toml", "app-classics/netlify.toml", "app-materials/public/_headers"].every((f) => /X-Frame-Options\W+DENY/.test(fileDi(f))));
t("libreria esterna con controllo di integrita'", ["hub/index.html", "hub/admin.html", "arena-sito/public/index.html", "app-audio/public/index.html"].every((f) =>
  (fileDi(f).match(/<script src="https:\/\/cdn\.jsdelivr\.net[^>]*>/g) ?? []).every((x) => x.includes('integrity="sha256-') && x.includes('crossorigin="anonymous"'))));

// ---------- account eliminato e rollback
await q("delete from auth.users where id = $1", [A]);
t("account eliminato: sessioni cancellate", (await q("select 1 from core.app_sessions where user_id = $1", [A])).length === 0);
const conta = async () => (await q("select (select count(*) from core.app_sessions)::int s, (select count(*) from core.passaggi)::int p, (select count(*) from public.note)::int n, (select count(*) from storage.objects)::int o, (select count(*) from core.profili)::int u"))[0];
const prima = JSON.stringify(await conta());
await db.exec(SQL("029_rollback.sql"));
t("rollback: dati intatti", JSON.stringify(await conta()) === prima);
t("rollback: policy, trigger e funzioni nuove rimossi, policy originali presenti",
  (await q("select count(*)::int n from pg_policies where policyname = 'cav_accesso_attivo'"))[0].n === 0 &&
  (await q("select count(*)::int n from pg_policies where policyname in ('note_mie','file_miei')"))[0].n === 2 &&
  (await q("select count(*)::int n from pg_trigger where tgname = 'cav_al_sospendere'"))[0].n === 0 &&
  (await q("select count(*)::int n from pg_proc where proname in ('sessione_apri','sessione_controlla','passaggio_richiedi','accesso_valido','stato_accesso','revoca_tutto','da_server_cav','conta')"))[0].n === 0 &&
  (await q("select to_regclass('core.limiti') is null and to_regclass('core.chiave_server') is null as v"))[0].v);
const attivo = async () => await come("authenticated", jB, async () => (await db.query("select public.accesso_attivo() v") as any).rows[0].v);
const siPrima = await attivo();
await q("update core.profili set sospeso = true where id = $1", [B]);
const dopoSospeso = await attivo();
await q("update core.profili set sospeso = false where id = $1", [B]);
t("rollback: accesso_attivo resta per le funzioni nuove (attivo si', sospeso no, anonimo non puo' chiamarla)", siPrima === true && dopoSospeso === false && !!(await diretto("anon", null, "select public.accesso_attivo()")));
t("rollback: pre-request tolto e funzione inerte", (await q("select 1 from pg_db_role_setting s join pg_roles r on r.oid = s.setrole where r.rolname = 'authenticator'")).length === 0 && (await diretto("authenticated", jB, "select public.cav_pre_request()")) === "");
await q("select public.passaggio_crea('dopo', $1, 'arena')", [B]);
t("rollback: blocco dei domini esterni e quota AI restano", /42501/.test(await inserisci(ID(10), "x@gmail.com")) && !!(await q("select public.ai_prenota($1, 'arena', 1000) v", [B]))[0].v);
t("rollback: scambio originale ripristinato", (await q("select public.passaggio_consuma('dopo','arena') v"))[0].v === B);
await db.exec(SQL("029_sessioni_senza_service_role.sql"));
await db.exec(SQL("029_sessioni_senza_service_role.sql"));
t("029 riapplicabile dopo il rollback e rieseguibile", true);

// ---------- richieste parallele vere (solo PostgreSQL con piu' connessioni): i limiti reggono
if (db.apriConn) {
  const jp = await login(ADMIN);
  await invecchia(); await q("delete from core.app_sessions");
  const conns: any[] = await Promise.all(Array.from({ length: 20 }, () => db.apriConn()));
  for (const x of conns) {
    await x.query("select set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claims', $2, false)", [ADMIN, JSON.stringify({ role: "authenticated", sub: ADMIN, session_id: jp.sid })]);
    await x.query("set role authenticated");
  }
  const esito = await Promise.allSettled(conns.map((x) => x.query("select public.passaggio_richiedi('arena', repeat('a',64))")));
  const riusciti = esito.filter((e) => e.status === "fulfilled").length;
  t("20 richieste di codice in parallelo: solo 8 accettate", riusciti === 8, String(riusciti));
  t("dopo le parallele resta un solo codice utilizzabile", (await q("select count(*)::int n from core.passaggi where profilo_id = $1 and usato_il is null and scade_il > now()", [ADMIN]))[0].n === 1);
  const v = casuale(), h = casuale();
  await q("insert into core.passaggi (hash_codice, profilo_id, app, sfida, sessione_hub) values ($1, $2, 'arena', $3, $4)", [h, ADMIN, sha(v), jp.sid]);
  for (const x of conns) { await x.query("reset role"); await x.query("set role service_role"); }
  await q("insert into core.chiave_server (hash) values ($1) on conflict do nothing", [sha(CHIAVE)]);
  const usi = await Promise.all(conns.map((x) => x.query("select public.passaggio_consuma($1, 'arena', $2, $3, $4) v", [h, v, CHIAVE, IP])));
  const buoni = usi.filter((u: any) => u.rows[0].v.profilo !== null).length;
  t("20 scambi paralleli dello stesso codice: uno solo riesce", buoni === 1, String(buoni));
  await q("delete from ai.utilizzo");
  const pren = await Promise.all(conns.map((x) => x.query("select public.ai_prenota($1, 'audio', 5) v", [ADMIN])));
  const passate = pren.filter((r: any) => r.rows[0].v !== null).length;
  t("20 prenotazioni AI parallele con quota 5: solo 5 passano", passate === 5, String(passate));
  await Promise.all(conns.map((x) => x.end()));
}
await db.chiudi?.();

console.log(`\n${ok} superate, ${ko} fallite.`);
process.exit(ko ? 1 : 0);
