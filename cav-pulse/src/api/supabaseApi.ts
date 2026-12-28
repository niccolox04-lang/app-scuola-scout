/**
 * Adattatore Supabase. NON È COLLEGATO a nessun progetto: riceve un client già costruito da fuori
 * (nessuna credenziale in questo codice, nessun import di librerie remote) e traduce le chiamate
 * dell'interfaccia (PulseApi) in funzioni RPC definite in supabase/migrations (0001-0007) e in Supabase Auth/Storage.
 *
 * Copertura (vedi coverageOf, mostrata anche nella schermata Integrazione):
 *  - "auth":        accesso, registrazione, recupero, secondo fattore, sessioni: Supabase Auth.
 *  - "rpc":         scrittura: funzione SQL con i controlli di autorizzazione nel database.
 *  - "lettura":     lettura: funzione SQL 0007 che restituisce già la forma dei dati dell'interfaccia (paginata, filtrata).
 *  - "calcolata":   panoramica, somiglianze, assistente: calcolate qui SOLO su dati letti dal servizio (nessun dato inventato).
 *  - "non_offerta": funzione che Supabase Auth non offre (chiudere un singolo dispositivo, codici di recupero): errore esplicito.
 *  - "solo_locale": strumenti dell'ambiente dimostrativo, senza significato con un servizio reale.
 *
 * LIMITE REALE: tutto è provato con un client simulato e contro PostgreSQL locale (PGlite); nulla è stato verificato
 * contro un progetto Supabase vero.
 */
import { runAi, validateAiOutput } from "../ai/ai";
import { AppError, type ErrorCode } from "../domain/errors";
import { validateStoredImage } from "../domain/images";
import { findSimilar, suggestClusters } from "../domain/similarity";
import { cleanText, validateClassification, validateTexts } from "../domain/validation";
import { buildDashboard } from "../services/dashboard";
import type { PulseApi, AuthCapabilities } from "./localApi";
import { ImageStore, type StorageLike } from "./supabaseStorage";

export interface SbError { message: string; status?: number; code?: string }
export interface SbResult<T = unknown> { data: T | null; error: SbError | null }
type SbUser = { id: string; email?: string; email_confirmed_at?: string | null; created_at?: string; last_sign_in_at?: string };
/** Sottoinsieme minimo del client di Supabase (@supabase/supabase-js) di cui questo adattatore ha bisogno. */
export interface SupabaseLikeClient {
  rpc(fn: string, args?: Record<string, unknown>): PromiseLike<SbResult>;
  from(table: string): { select(cols?: string): PromiseLike<SbResult<unknown[]>> & { eq(c: string, v: unknown): PromiseLike<SbResult<unknown[]>> } };
  storage?: StorageLike;
  auth: {
    signUp(a: { email: string; password: string; options?: Record<string, unknown> }): PromiseLike<SbResult>;
    signInWithPassword(a: { email: string; password: string }): PromiseLike<SbResult<{ user?: { id: string } }>>;
    signOut(a?: { scope?: "global" | "local" | "others" }): PromiseLike<{ error: SbError | null }>;
    resend(a: { type: "signup"; email: string }): PromiseLike<SbResult>;
    verifyOtp(a: { token_hash: string; type: "email" | "recovery" }): PromiseLike<SbResult>;
    resetPasswordForEmail(email: string, o?: { redirectTo?: string }): PromiseLike<SbResult>;
    updateUser(a: { password?: string }): PromiseLike<SbResult>;
    getUser(): PromiseLike<SbResult<{ user: SbUser }>>;
    mfa: {
      enroll(a: { factorType: "totp" }): PromiseLike<SbResult<{ id: string; totp: { secret: string; uri: string } }>>;
      challenge(a: { factorId: string }): PromiseLike<SbResult<{ id: string }>>;
      verify(a: { factorId: string; challengeId: string; code: string }): PromiseLike<SbResult>;
      unenroll(a: { factorId: string }): PromiseLike<SbResult>;
      listFactors(): PromiseLike<SbResult<{ totp: { id: string; status: string }[] }>>;
      getAuthenticatorAssuranceLevel(): PromiseLike<SbResult<{ currentLevel: string | null; nextLevel: string | null }>>;
    };
  };
}

export type Coverage = "auth" | "rpc" | "lettura" | "calcolata" | "non_offerta" | "solo_locale";
/** Funzioni che esistono solo nell'ambiente dimostrativo locale e non hanno senso con un servizio reale. */
export const LOCAL_ONLY = ["devSignIn", "resetDemo", "demoAccounts", "demoLoginInfo", "demoEmailOf", "mailbox", "clearMailbox", "demoPeekSecret"];
/** Funzioni che Supabase Auth non offre ai client: l'adattatore lo dichiara con un errore, non le simula. */
export const NOT_OFFERED = ["revokeSession"];
export class NotReadyError extends AppError {
  constructor(method: string) { super("invalid", `Funzione non ancora disponibile con il servizio remoto: ${method}.`); this.name = "NotReadyError"; }
}

/* ------------------------------------------------------------------ errori ------------------------------------------------------------------ */

/** Parole che rivelano dettagli tecnici del database: un messaggio che le contiene non viene mai mostrato. */
const TECHNICAL = /pulse\.|public\.|auth\.|storage\.|violates|constraint|relation|column|syntax|duplicate key|function |schema|permission denied|jwt|sql|postgres|\bat \w+:\d+/i;
const FRIENDLY: Record<string, { code: ErrorCode; message: string }> = {
  "42501": { code: "forbidden", message: "Non hai i permessi per questa operazione." },
  P0002: { code: "not_found", message: "Contenuto non trovato o non disponibile." },
  "22023": { code: "invalid", message: "I dati inseriti non sono validi." },
  "23505": { code: "conflict", message: "Operazione già effettuata." },
  "54000": { code: "rate_limited", message: "Hai fatto troppe operazioni: riprova più tardi." },
};
const safeMessage = (m: string) => m.length >= 3 && m.length <= 140 && !TECHNICAL.test(m) && /^[\p{L}\p{N} ,.'’:;()«»"%/\-–!?]+$/u.test(m);

/** Traduce un errore del servizio in un errore dell'applicazione: nessun dettaglio interno arriva all'interfaccia. */
export function toAppError(e: SbError | null | undefined, fallback = "Operazione non riuscita. Riprova."): AppError {
  if (!e) return new AppError("invalid", fallback);
  const code = e.code ?? "";
  const known = FRIENDLY[code];
  if (known) return new AppError(known.code, safeMessage(e.message) ? e.message : known.message);
  if (e.status === 401 || code === "PGRST301" || /jwt|not authenticated|session/i.test(e.message)) return new AppError("unauthenticated", "Sessione scaduta: accedi di nuovo.");
  if (e.status === 403) return new AppError("forbidden", "Non hai i permessi per questa operazione.");
  if (e.status === 404 || code === "PGRST202") return new AppError("not_found", "Contenuto non trovato o non disponibile.");
  if (e.status === 429) return new AppError("rate_limited", "Hai fatto troppe operazioni: riprova più tardi.");
  if (/^(22|23)/.test(code)) return new AppError("invalid", "I dati inseriti non sono validi.");
  return new AppError("invalid", fallback);
}
const fail = (e: SbError | null, fallback?: string) => { if (e) throw toAppError(e, fallback); };
/** Un client che lancia (rete assente, timeout) non deve mai mostrare il messaggio del browser. */
async function safely<T>(p: PromiseLike<T>): Promise<T> {
  try { return await p; } catch (e) { if (e instanceof AppError) throw e; throw new AppError("invalid", "Servizio non raggiungibile. Controlla la connessione e riprova."); }
}

/* ------------------------------------------------------------------ validazione ------------------------------------------------------------------ */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const bad = () => new AppError("invalid", "Risposta del servizio non valida.");
const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
/** Controlla che la risposta sia un oggetto con le chiavi richieste (e id in forma di UUID, se richiesto). */
function expectObj<T>(x: unknown, keys: string[]): T {
  if (!isObj(x) || !keys.every((k) => k in x)) throw bad();
  if ("id" in x && keys.includes("id") && typeof x.id === "string" && !UUID.test(x.id)) throw bad();
  return x as T;
}
function expectItems<T>(x: unknown, keys: string[]): T[] {
  if (!Array.isArray(x)) throw bad();
  return x.map((i) => expectObj<T>(i, keys));
}
/** Argomenti verificati prima di spedire la richiesta: l'identificativo deve essere un UUID, i testi hanno un tetto, i valori ammessi sono chiusi. */
const ID_PARAMS = /^p_(id|report|proposal|group|member|flag|task|initiative|user|referent|target)$/;
const ENUMS: Record<string, readonly string[]> = {
  p_visibility: ["standard", "riservata"], p_type: ["report", "proposal"], p_action: ["prendi", "lascia", "completa"], p_role: ["studente", "moderatore", "referente", "admin"],
};
const DECISIONS: Record<string, readonly string[]> = {
  moderate_report: ["approva", "respingi", "nascondi", "presa_in_carico", "risolta", "ripristina"],
  moderate_proposal: ["approva", "respingi", "nascondi"],
};
function checkArgs(fn: string, a: Record<string, unknown>) {
  const invalid = () => new AppError("invalid", "I dati inseriti non sono validi.");
  for (const [k, v] of Object.entries(a)) {
    if (v === undefined) throw invalid();
    if (ID_PARAMS.test(k) && !(v === null && fn === "create_proposal_draft") && !(typeof v === "string" && UUID.test(v))) throw invalid();
    if (k === "p_reports" && !(Array.isArray(v) && v.length <= 100 && v.every((x) => typeof x === "string" && UUID.test(x)))) throw invalid();
    if (typeof v === "string" && v.length > 6000) throw invalid();
    if (k in ENUMS && !ENUMS[k].includes(v as string)) throw invalid();
    if (k === "p_decision" && !(DECISIONS[fn] ?? []).includes(v as string)) throw invalid();
    if (k === "p_days" && !(Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 365)) throw invalid();
    if ((k === "p_accept" || k === "p_active" || k === "p_approve" || k === "p_hide") && typeof v !== "boolean") throw invalid();
  }
}

/* ------------------------------------------------------------------ scritture ------------------------------------------------------------------ */

type A = Record<string, unknown>;
export type Ret = "uuid" | "bool" | "void" | "json";
/** Ogni scrittura con la funzione SQL che chiama, i nomi dei parametri e il tipo atteso della risposta: verificati dai test contro le migrazioni. */
export const RPC_MAP: Record<string, { fn: string; ret: Ret; args: (...a: any[]) => A }> = {
  createReport: { fn: "create_report", ret: "uuid", args: (i) => ({ p_title: i.title, p_description: i.description, p_category: i.category, p_sede: i.sede, p_topic: i.topic, p_visibility: i.visibility }) },
  withdrawReport: { fn: "withdraw_report", ret: "void", args: (id) => ({ p_id: id }) },
  createDraft: { fn: "create_proposal_draft", ret: "uuid", args: (i) => ({ p_title: i.title, p_problem: i.problem, p_solution: i.solution, p_benefits: i.benefits, p_resources: i.resources, p_difficulties: i.difficulties, p_kind: i.kind, p_category: i.category, p_sede: i.sede, p_topic: i.topic, p_group: i.groupId ?? null, p_wants: !!i.wantsCollaborators, p_skills: i.collaboratorSkills ?? [] }) },
  updateDraft: { fn: "update_proposal_draft", ret: "void", args: (id, i) => ({ p_id: id, p_title: i.title, p_problem: i.problem, p_solution: i.solution, p_benefits: i.benefits, p_resources: i.resources, p_difficulties: i.difficulties, p_kind: i.kind, p_category: i.category, p_sede: i.sede, p_topic: i.topic, p_wants: !!i.wantsCollaborators, p_skills: i.collaboratorSkills ?? [] }) },
  submitProposal: { fn: "submit_proposal", ret: "void", args: (id) => ({ p_id: id }) },
  toggleSupport: { fn: "toggle_support", ret: "bool", args: (id) => ({ p_proposal: id }) },
  changeStatus: { fn: "change_proposal_status", ret: "void", args: (id, to, reason) => ({ p_proposal: id, p_to: to, p_reason: reason }) },
  requestCollaboration: { fn: "request_collaboration", ret: "void", args: (id, area, av) => ({ p_proposal: id, p_area: area, p_availability: av }) },
  withdrawCollaboration: { fn: "withdraw_collaboration", ret: "void", args: (id) => ({ p_member: id }) },
  flag: { fn: "flag_content", ret: "void", args: (type, id, reason) => ({ p_type: type, p_target: id, p_reason: reason }) },
  approveReportImage: { fn: "approve_report_image", ret: "void", args: (id, ok) => ({ p_report: id, p_approve: !!ok }) },
  moderateReport: { fn: "moderate_report", ret: "void", args: (id, d, reason) => ({ p_report: id, p_decision: d, p_reason: reason }) },
  moderateProposal: { fn: "moderate_proposal", ret: "void", args: (id, d, reason) => ({ p_proposal: id, p_decision: d, p_reason: reason }) },
  resolveFlag: { fn: "resolve_flag", ret: "void", args: (id, accept, reason, hide) => ({ p_flag: id, p_accept: accept, p_reason: reason, p_hide: !!hide }) },
  suspendAuthor: { fn: "suspend_author_of", ret: "void", args: (t, id, days, reason) => ({ p_type: t, p_target: id, p_days: days, p_reason: reason }) },
  createGroup: { fn: "create_group", ret: "uuid", args: (i, ids) => ({ p_title: i.title, p_summary: i.summary, p_category: i.category, p_sede: i.sede, p_topic: i.topic, p_reports: ids }) },
  addToGroup: { fn: "add_to_group", ret: "void", args: (g, r) => ({ p_group: g, p_report: r }) },
  removeFromGroup: { fn: "unlink_report", ret: "void", args: (r, reason) => ({ p_report: r, p_reason: reason }) },
  assignReferent: { fn: "assign_referent", ret: "void", args: (p, r) => ({ p_proposal: p, p_referent: r }) },
  reviewCollaboration: { fn: "review_collaboration", ret: "void", args: (id, ok) => ({ p_member: id, p_accept: ok }) },
  createInitiative: { fn: "create_initiative", ret: "uuid", args: (p, i) => ({ p_proposal: p, p_title: i.title, p_description: i.description }) },
  setStage: { fn: "set_initiative_stage", ret: "void", args: (id, s, reason, outcome) => ({ p_id: id, p_stage: s, p_reason: reason, p_outcome: outcome ?? null }) },
  addTask: { fn: "add_task", ret: "uuid", args: (id, t) => ({ p_initiative: id, p_title: t }) },
  taskAction: { fn: "task_action", ret: "void", args: (id, a) => ({ p_task: id, p_action: a }) },
  postUpdate: { fn: "post_update", ret: "uuid", args: (p, i) => ({ p_proposal: p, p_kind: i.kind, p_title: i.title, p_body: i.body }) },
  setRole: { fn: "set_role", ret: "void", args: (id, role, reason) => ({ p_user: id, p_role: role, p_reason: reason }) },
  setActive: { fn: "set_active", ret: "void", args: (id, a, reason) => ({ p_user: id, p_active: a, p_reason: reason }) },
  deleteMyAccount: { fn: "delete_my_account", ret: "void", args: () => ({}) },
  exportMyData: { fn: "export_my_data", ret: "json", args: () => ({}) },
};

/* ------------------------------------------------------------------ letture ------------------------------------------------------------------ */

export type ReadKind = "list" | "one" | "plain";
/** Ogni lettura con la funzione SQL (migrazione 0007), il tipo di risposta e le chiavi obbligatorie di ogni elemento. */
export const READ_MAP: Record<string, { fn: string; kind: ReadKind; keys: string[]; args: (...a: any[]) => A }> = {
  listReports: { fn: "list_reports", kind: "list", keys: ["id", "title", "status", "visibility", "date"], args: (f) => ({ p_filters: cleanFilters(f) }) },
  myReports: { fn: "my_reports", kind: "list", keys: ["id", "title", "status", "mine"], args: () => ({}) },
  getReport: { fn: "get_report", kind: "one", keys: ["id", "title", "status", "history"], args: (id) => ({ p_id: id }) },
  staffReports: { fn: "staff_reports", kind: "list", keys: ["id", "title", "status", "visibility"], args: () => ({}) },
  listGroups: { fn: "list_groups", kind: "list", keys: ["id", "title", "status", "reports"], args: (f) => ({ p_filters: cleanFilters(f) }) },
  getGroup: { fn: "get_group", kind: "one", keys: ["id", "title", "status", "reports"], args: (id) => ({ p_id: id }) },
  listProposals: { fn: "list_proposals", kind: "list", keys: ["id", "title", "status", "supportCount"], args: (f) => ({ p_filters: cleanFilters(f) }) },
  myProposals: { fn: "my_proposals", kind: "list", keys: ["id", "title", "status", "mine"], args: () => ({}) },
  getProposal: { fn: "get_proposal", kind: "one", keys: ["id", "title", "status", "history", "updates"], args: (id) => ({ p_id: id }) },
  staffProposals: { fn: "staff_proposals", kind: "list", keys: ["id", "title", "status", "moderation"], args: () => ({}) },
  listInitiatives: { fn: "list_initiatives", kind: "list", keys: ["id", "title", "stage", "proposalId"], args: (f) => ({ p_filters: cleanFilters(f) }) },
  getInitiative: { fn: "get_initiative", kind: "one", keys: ["id", "title", "stage", "tasks"], args: (id) => ({ p_id: id }) },
  listUpdates: { fn: "list_updates", kind: "list", keys: ["id", "proposalId", "kind", "title"], args: (kind) => ({ p_kind: kind ?? null }) },
  listFlags: { fn: "list_flags", kind: "list", keys: ["id", "targetType", "targetId", "reason", "status"], args: () => ({}) },
  users: { fn: "list_users", kind: "list", keys: ["id", "alias", "role", "active"], args: () => ({}) },
  auditLog: { fn: "list_audit", kind: "list", keys: ["id", "actorAlias", "action", "at"], args: () => ({}) },
  listCollaborations: { fn: "list_collaborations", kind: "plain", keys: ["id", "alias", "area", "status"], args: (p) => ({ p_proposal: p }) },
  queue: { fn: "moderation_queue", kind: "plain", keys: ["reports", "proposals", "reservedOpen"], args: () => ({}) },
  referents: { fn: "list_referents", kind: "plain", keys: ["id", "alias"], args: () => ({}) },
};
const FILTER_KEYS = ["category", "sede", "status", "topic", "text", "sort", "needsCollaborators"];
/** Filtri ammessi: solo le chiavi note, solo testo breve (o booleano). Il resto viene scartato, mai spedito. */
export function cleanFilters(f: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!isObj(f)) return out;
  for (const k of FILTER_KEYS) {
    const v = f[k];
    if (typeof v === "string" && v.trim() && v.length <= 100) out[k] = v.trim();
    else if (k === "needsCollaborators" && typeof v === "boolean") out[k] = v;
  }
  if ("sort" in out && !["sostegno", "recenti"].includes(out.sort as string)) delete out.sort;
  return out;
}
const PAGE = 100, MAX_PAGES = 50;

export function coverageOf(allMethods: string[]): Record<string, Coverage> {
  const out: Record<string, Coverage> = {};
  for (const m of allMethods) {
    out[m] = LOCAL_ONLY.includes(m) ? "solo_locale" : NOT_OFFERED.includes(m) ? "non_offerta" : (AUTH_METHODS as readonly string[]).includes(m) ? "auth"
      : m in RPC_MAP ? "rpc" : m in READ_MAP ? "lettura" : CALCULATED.includes(m) ? "calcolata" : "non_offerta";
  }
  return out;
}
const AUTH_METHODS = ["authCapabilities", "register", "verifyEmail", "resendVerification", "requestPasswordReset", "resetPassword", "resetTokenValid", "login", "completeMfa", "enrollStart", "enrollConfirm", "signOut", "me", "accountInfo", "changePassword", "mfaSetupStart", "mfaSetupConfirm", "mfaDisable", "listSessions", "revokeOtherSessions"] as const;
const CALCULATED = ["dashboard", "similarReports", "groupSuggestions", "aiRephrase", "aiSummarize", "aiSuggestSolutions", "aiProposalDraft"];

/** Il contratto completo dell'interfaccia: il compilatore obbliga l'adattatore ad avere tutti i metodi con gli stessi tipi. */
export type SupabaseContract = Omit<PulseApi, "auth">;
type Method = Exclude<keyof SupabaseContract, "demoEmailOf">;
type Ok<K extends Method> = Awaited<ReturnType<SupabaseContract[K]>>;
type Args<K extends Method> = Parameters<SupabaseContract[K]>;
const isPublicReportView = (r: { visibility: string; status: string }) => r.visibility === "standard" && ["pubblicata", "presa_in_carico", "risolta"].includes(r.status);

/* ------------------------------------------------------------------ adattatore ------------------------------------------------------------------ */

export class SupabaseApi implements SupabaseContract {
  private enrolling = new Map<string, { secret: string; uri: string }>();
  readonly images: ImageStore;
  constructor(private c: SupabaseLikeClient, private redirectBase: string, images?: ImageStore) { this.images = images ?? new ImageStore(c.storage); }

  /** Sessioni e codici di recupero: ciò che Supabase Auth offre davvero. */
  authCapabilities(): AuthCapabilities { return { simulated: false, registration: true, passwordReset: true, mfa: true, sessionList: false, sessionRevokeOne: false, recoveryCodes: false }; }

  /* --- accesso (Supabase Auth) --- */
  async register(email: string, password: string, sede: string, acceptTerms: boolean) {
    if (!acceptTerms) throw new AppError("invalid", "Per registrarti devi confermare di aver letto informativa e regole.", { terms: "Conferma di aver letto informativa e regole." });
    // Il ruolo NON viaggia mai nei metadati: il trigger lato database assegna sempre "studente".
    fail((await safely(this.c.auth.signUp({ email, password, options: { data: { sede }, emailRedirectTo: `${this.redirectBase}#/verifica` } }))).error, "Registrazione non riuscita. Controlla i dati e riprova.");
  }
  async verifyEmail(token: string) { fail((await safely(this.c.auth.verifyOtp({ token_hash: token, type: "email" }))).error, "Collegamento non valido o scaduto."); }
  async resendVerification(email: string) { fail((await safely(this.c.auth.resend({ type: "signup", email }))).error); }
  async requestPasswordReset(email: string) { fail((await safely(this.c.auth.resetPasswordForEmail(email, { redirectTo: `${this.redirectBase}#/reimposta` }))).error); }
  async resetTokenValid() { return true; } // il collegamento di Supabase non si può controllare senza consumarlo
  async resetPassword(token: string, password: string) {
    fail((await safely(this.c.auth.verifyOtp({ token_hash: token, type: "recovery" }))).error, "Collegamento non valido o scaduto.");
    fail((await safely(this.c.auth.updateUser({ password }))).error, "Password non accettata.");
  }
  async login(email: string, password: string): Promise<{ kind: "ok" } | { kind: "mfa" | "enroll"; pending: string }> {
    const r = await safely(this.c.auth.signInWithPassword({ email, password }));
    if (r.error) throw new AppError("unauthenticated", "Email o password non corretti.");
    const lvl = (await safely(this.c.auth.mfa.getAuthenticatorAssuranceLevel())).data;
    const factors = (await safely(this.c.auth.mfa.listFactors())).data?.totp.filter((f) => f.status === "verified") ?? [];
    if (lvl?.nextLevel === "aal2" && lvl.currentLevel !== "aal2" && factors[0]) {
      const ch = await safely(this.c.auth.mfa.challenge({ factorId: factors[0].id })); fail(ch.error);
      return { kind: "mfa", pending: `${factors[0].id}:${ch.data!.id}` };
    }
    const role = (await this.me())?.role ?? null;
    if (role && role !== "studente" && !factors.length) {
      const en = await safely(this.c.auth.mfa.enroll({ factorType: "totp" })); fail(en.error);
      this.enrolling.set(en.data!.id, en.data!.totp); return { kind: "enroll", pending: en.data!.id };
    }
    return { kind: "ok" };
  }
  async completeMfa(pending: string, code: string) {
    const [factorId, challengeId] = pending.split(":");
    if (!factorId || !challengeId) throw new AppError("unauthenticated", "Verifica scaduta: accedi di nuovo.");
    const r = await safely(this.c.auth.mfa.verify({ factorId, challengeId, code }));
    if (r.error) throw new AppError("unauthenticated", "Codice non corretto o scaduto.");
  }
  async enrollStart(pending: string) { const e = this.enrolling.get(pending); if (!e) throw new AppError("unauthenticated", "Verifica scaduta: accedi di nuovo."); return e; }
  async enrollConfirm(pending: string, code: string): Promise<string[]> {
    const ch = await safely(this.c.auth.mfa.challenge({ factorId: pending })); fail(ch.error);
    const v = await safely(this.c.auth.mfa.verify({ factorId: pending, challengeId: ch.data!.id, code }));
    if (v.error) throw new AppError("invalid", "Codice non corretto. Controlla l'ora del telefono e riprova.");
    this.enrolling.delete(pending);
    return []; // Supabase non prevede codici di recupero (authCapabilities().recoveryCodes = false): il ripristino passa dall'amministrazione
  }
  async signOut() { await safely(this.c.auth.signOut({ scope: "local" })); }
  async changePassword(current: string, next: string) {
    const u = (await safely(this.c.auth.getUser())).data?.user; if (!u?.email) throw new AppError("unauthenticated", "Sessione scaduta: accedi di nuovo.");
    const r = await safely(this.c.auth.signInWithPassword({ email: u.email, password: current }));
    if (r.error) throw new AppError("invalid", "La password attuale non è corretta.", { current: "Password attuale non corretta." });
    fail((await safely(this.c.auth.updateUser({ password: next }))).error, "Password non accettata.");
    // Dopo un cambio di password le altre sessioni vanno chiuse: lo fa il servizio con il globale "others".
    fail((await safely(this.c.auth.signOut({ scope: "others" }))).error);
  }
  async mfaSetupStart() { const en = await safely(this.c.auth.mfa.enroll({ factorType: "totp" })); fail(en.error); this.enrolling.set(en.data!.id, en.data!.totp); return { ...en.data!.totp, factorId: en.data!.id } as Ok<"mfaSetupStart">; }
  async mfaSetupConfirm(code: string): Promise<string[]> { const id = [...this.enrolling.keys()].pop(); if (!id) throw new AppError("invalid", "Avvia prima la configurazione."); return this.enrollConfirm(id, code); }
  async mfaDisable(password: string, code: string) {
    if (((await this.me())?.role ?? "studente") !== "studente") throw new AppError("forbidden", "Per il personale la verifica in due passaggi è obbligatoria.");
    const u = (await safely(this.c.auth.getUser())).data?.user; if (!u?.email) throw new AppError("unauthenticated", "Sessione scaduta: accedi di nuovo.");
    if ((await safely(this.c.auth.signInWithPassword({ email: u.email, password }))).error) throw new AppError("invalid", "La password non è corretta.", { password: "Password non corretta." });
    const f = (await safely(this.c.auth.mfa.listFactors())).data?.totp.find((x) => x.status === "verified"); if (!f) throw new AppError("invalid", "La verifica in due passaggi non è attiva.");
    const ch = await safely(this.c.auth.mfa.challenge({ factorId: f.id })); fail(ch.error);
    const v = await safely(this.c.auth.mfa.verify({ factorId: f.id, challengeId: ch.data!.id, code }));
    if (v.error) throw new AppError("invalid", "Codice non corretto o scaduto.");
    fail((await safely(this.c.auth.mfa.unenroll({ factorId: f.id }))).error);
  }
  async accountInfo(): Promise<Ok<"accountInfo">> {
    const u = (await safely(this.c.auth.getUser())).data?.user; if (!u) throw new AppError("unauthenticated", "Sessione scaduta: accedi di nuovo.");
    const factors = (await safely(this.c.auth.mfa.listFactors())).data?.totp.filter((f) => f.status === "verified") ?? [];
    return { email: u.email ?? null, emailVerified: !!u.email_confirmed_at, mfaEnabled: factors.length > 0, recoveryLeft: 0, passwordSet: true, createdAt: u.created_at ? Date.parse(u.created_at) || 0 : 0, simulatedSession: false } as Ok<"accountInfo">;
  }
  /** Supabase non espone l'elenco dei dispositivi: si mostra soltanto la sessione corrente, senza inventarne altre. */
  async listSessions(): Promise<Ok<"listSessions">> {
    const u = (await safely(this.c.auth.getUser())).data?.user; if (!u) throw new AppError("unauthenticated", "Sessione scaduta: accedi di nuovo.");
    return [{ id: "corrente", device: "Questo dispositivo", createdAt: u.last_sign_in_at ? Date.parse(u.last_sign_in_at) || 0 : 0, current: true }] as Ok<"listSessions">;
  }
  async revokeSession(_id: string): Promise<void> { throw new AppError("invalid", "Il servizio non permette di chiudere un singolo dispositivo: usa «Esci dagli altri dispositivi»."); }
  async revokeOtherSessions() { fail((await safely(this.c.auth.signOut({ scope: "others" }))).error); }
  async me(): Promise<Ok<"me">> {
    const r = await safely(this.c.rpc("my_profile"));
    if (r.error) { const e = toAppError(r.error); if (e.code === "unauthenticated" || e.code === "forbidden") return null; throw e; }
    if (r.data === null) return null;
    return expectObj<Ok<"me">>(r.data, ["id", "alias", "role"]);
  }

  /* --- strumenti dell'ambiente dimostrativo: nessun significato con un servizio reale --- */
  async demoAccounts() { return []; }
  async devSignIn(_id: string): Promise<never> { throw new AppError("forbidden", "Non disponibile."); }
  async resetDemo(): Promise<never> { throw new AppError("forbidden", "Non disponibile con il servizio remoto."); }
  async demoLoginInfo() { return []; }
  demoEmailOf = (_id: string) => "";
  mailbox() { return []; }
  clearMailbox() { /* nessuna posta simulata */ }
  demoPeekSecret(): string | null { return null; }

  /* --- letture: funzioni SQL 0007, risposte controllate, immagini con URL firmati --- */
  private async rpcRaw(fn: string, args: A) {
    const r = await safely(this.c.rpc(fn, args)); fail(r.error); return r.data;
  }
  /** Scorre le pagine (100 alla volta) fino al totale: nessuna lista silenziosamente troncata. */
  private async all<T>(fn: string, base: A, keys: string[]): Promise<T[]> {
    const out: T[] = [];
    for (let page = 0; page < MAX_PAGES; page++) {
      const d = await this.rpcRaw(fn, { ...base, p_limit: PAGE, p_offset: page * PAGE });
      if (!isObj(d) || !Array.isArray(d.items) || typeof d.total !== "number") throw bad();
      const items = expectItems<T>(d.items, keys);
      out.push(...items);
      if (!items.length || out.length >= d.total) break;
    }
    return out;
  }
  private async read(method: string, ...a: unknown[]): Promise<any> {
    const m = READ_MAP[method]; const args = m.args(...a);
    checkArgs(m.fn, args);
    if (m.kind === "list") return this.hydrate(await this.all(m.fn, args, m.keys));
    const d = await this.rpcRaw(m.fn, args);
    if (m.kind === "one") return this.hydrate(expectObj(d, m.keys));
    if (method === "queue") return this.hydrate(expectObj(d, m.keys));
    return expectItems(d, m.keys);
  }
  /** Sostituisce ogni "imagePath" con un URL firmato a scadenza breve (file mancante = nessuna immagine). */
  private async hydrate<T>(v: T): Promise<T> {
    const nodes: Record<string, unknown>[] = [];
    const walk = (x: unknown) => { if (Array.isArray(x)) x.forEach(walk); else if (isObj(x)) { if ("imagePath" in x) nodes.push(x); Object.values(x).forEach(walk); } };
    walk(v);
    for (let i = 0; i < nodes.length; i += 4) {
      await Promise.all(nodes.slice(i, i + 4).map(async (n) => {
        const p = typeof n.imagePath === "string" ? n.imagePath : null; delete n.imagePath;
        try { n.image = await this.images.signedUrl(p); } catch { n.image = null; }
      }));
    }
    return v;
  }
  listReports(f?: Args<"listReports">[0]) { return this.read("listReports", f) as Promise<Ok<"listReports">>; }
  myReports() { return this.read("myReports") as Promise<Ok<"myReports">>; }
  getReport(id: string) { return this.read("getReport", id) as Promise<Ok<"getReport">>; }
  staffReports() { return this.read("staffReports") as Promise<Ok<"staffReports">>; }
  listGroups(f?: Args<"listGroups">[0]) { return this.read("listGroups", f) as Promise<Ok<"listGroups">>; }
  getGroup(id: string) { return this.read("getGroup", id) as Promise<Ok<"getGroup">>; }
  listProposals(f?: Args<"listProposals">[0]) { return this.read("listProposals", f) as Promise<Ok<"listProposals">>; }
  myProposals() { return this.read("myProposals") as Promise<Ok<"myProposals">>; }
  getProposal(id: string) { return this.read("getProposal", id) as Promise<Ok<"getProposal">>; }
  staffProposals() { return this.read("staffProposals") as Promise<Ok<"staffProposals">>; }
  listInitiatives(f?: Args<"listInitiatives">[0]) { return this.read("listInitiatives", f) as Promise<Ok<"listInitiatives">>; }
  getInitiative(id: string) { return this.read("getInitiative", id) as Promise<Ok<"getInitiative">>; }
  listUpdates(kind?: "aggiornamento" | "risultato") {
    if (kind !== undefined && kind !== "aggiornamento" && kind !== "risultato") return Promise.reject(new AppError("invalid", "Tipo di aggiornamento non valido."));
    return this.read("listUpdates", kind) as Promise<Ok<"listUpdates">>;
  }
  listFlags() { return this.read("listFlags") as Promise<Ok<"listFlags">>; }
  users() { return this.read("users") as Promise<Ok<"users">>; }
  auditLog() { return this.read("auditLog") as Promise<Ok<"auditLog">>; }
  listCollaborations(p: string) { return this.read("listCollaborations", p) as Promise<Ok<"listCollaborations">>; }
  queue() { return this.read("queue") as Promise<Ok<"queue">>; }
  referents() { return this.read("referents") as Promise<Ok<"referents">>; }

  /* --- calcolate sui dati letti (nessun dato inventato) --- */
  async dashboard(f?: Args<"dashboard">[0]): Promise<Ok<"dashboard">> {
    const [groups, proposals, initiatives, reports, updates] = await Promise.all([this.listGroups(f), this.listProposals(f), this.listInitiatives(f), this.listReports(f), this.listUpdates()]);
    return buildDashboard({ groups, proposals, initiatives, reports, updates } as never) as Ok<"dashboard">;
  }
  async similarReports(d: Args<"similarReports">[0]): Promise<Ok<"similarReports">> {
    const cls = validateClassification(d);
    const target = { id: "bozza", title: cleanText(d.title), description: cleanText(d.description), ...cls };
    if (target.title.length + target.description.length < 20) return [];
    const pool = (await this.listReports({ category: cls.category, sede: cls.sede })).filter(isPublicReportView);
    return findSimilar(target, pool as never[], 3).map(({ item, match }) => ({ report: item, shared: match.shared })) as Ok<"similarReports">;
  }
  async groupSuggestions(): Promise<Ok<"groupSuggestions">> {
    const pool = (await this.staffReports()).filter((r) => !r.groupId && (isPublicReportView(r) || (r.visibility === "riservata" && r.status === "presa_in_carico")));
    return suggestClusters(pool.map((r) => ({ ...r })) as never[]).map(({ seed, members }) => ({
      reports: [seed, ...members.map((m) => m.item)], shared: members[0].match.shared,
      warnings: [...new Set(members.flatMap((m) => m.match.warnings))], score: Math.round(Math.min(...members.map((m) => m.match.score)) * 100),
    })) as Ok<"groupSuggestions">;
  }
  /** Assistente facoltativo: regole locali, nessuna rete, nessun dato personale; le segnalazioni riservate non vengono mai elaborate. */
  async aiRephrase(text: string) {
    const t = validateTexts({ text }, { text: { label: "Testo", min: 10, max: 1500, multiline: true } }).values.text;
    return runAi({ remote: null, allowExternal: false, call: (p) => p.rephrase(t), check: (v) => validateAiOutput(v) });
  }
  async aiSummarize(groupId: string) {
    const g = await this.getGroup(groupId);
    const texts = g.reports.filter(isPublicReportView).map((r) => `${r.title}. ${r.description}`);
    return runAi({ remote: null, allowExternal: false, call: (p) => p.summarize(texts), check: (v) => validateAiOutput(v) });
  }
  async aiSuggestSolutions(groupId: string) {
    const g = await this.getGroup(groupId);
    const texts = g.reports.filter(isPublicReportView).map((r) => `${r.title}. ${r.description}`);
    return runAi({ remote: null, allowExternal: false, call: (p) => p.suggestSolutions({ category: g.category as never, topic: g.topic, texts }), check: (v) => { v.forEach((x) => validateAiOutput(x)); return v; } });
  }
  async aiProposalDraft(reportId: string) {
    const r = await this.getReport(reportId);
    if (r.visibility === "riservata") throw new AppError("forbidden", "Le segnalazioni riservate non vengono elaborate dall'assistente.");
    return runAi({ remote: null, allowExternal: false, call: (p) => p.proposalDraft({ title: cleanText(r.title), description: cleanText(r.description), category: r.category as never }) });
  }

  /* --- scritture con immagine --- */
  async createReport(i: Args<"createReport">[0]): Promise<Ok<"createReport">> {
    const image = i.image ?? null;
    // L'immagine si controlla PRIMA di creare la segnalazione: un file non valido non lascia segnalazioni a metà.
    if (image) { if (!this.images.available) throw new AppError("storage", "Il caricamento delle immagini non è configurato."); validateStoredImage(image); }
    const id = (await this.call("createReport", i)) as string;
    if (!image) return this.getReport(id);
    let path: string | null = null;
    try {
      const uid = (await safely(this.c.auth.getUser())).data?.user?.id; if (!uid) throw new AppError("unauthenticated", "Sessione scaduta: accedi di nuovo.");
      const up = await this.images.upload(uid, image, crypto.randomUUID()); path = up.path;
      const r = await safely(this.c.rpc("attach_report_image", { p_report: id, p_path: up.path, p_mime: up.mime, p_bytes: up.bytes })); fail(r.error);
    } catch (e) {
      if (path) await this.images.remove(path).catch(() => undefined); // nessun file orfano
      throw new AppError("storage", "La segnalazione è stata inviata, ma l'immagine non è stata caricata. Se vuoi allegarla, invia una nuova segnalazione.");
    }
    return this.getReport(id);
  }
  async withdrawReport(id: string) {
    // Il percorso del file si legge PRIMA del ritiro: dopo, la segnalazione non lo contiene più.
    let path: string | null = null;
    try { path = ((await safely(this.c.rpc("get_report", { p_id: id }))).data as { imagePath?: string } | null)?.imagePath ?? null; } catch { path = null; }
    await this.call("withdrawReport", id);
    if (path) await this.images.remove(path).catch(() => undefined); // se non si riesce, la funzione di conservazione lo elimina comunque
  }
  async moderateReport(id: string, decision: Args<"moderateReport">[1], reason: string, approveImage = false) {
    await this.call("moderateReport", id, decision, reason);
    if (approveImage && decision === "approva") await this.call("approveReportImage", id, true);
    return this.getReport(id);
  }
  async approveReportImage(id: string, ok: boolean) { await this.call("approveReportImage", id, ok); }
  async deleteMyAccount() {
    // I file propri si tolgono dal bucket attraverso l'API di Storage (non con DELETE diretto sulle tabelle interne).
    try { const mine = (await this.rpcRaw("my_reports", { p_limit: 100, p_offset: 0 })) as { items?: { imagePath?: string }[] }; for (const r of mine.items ?? []) if (r.imagePath) await this.images.remove(r.imagePath).catch(() => undefined); } catch { /* si procede: la funzione di conservazione elimina i file rimasti */ }
    await this.call("deleteMyAccount");
    await safely(this.c.auth.signOut({ scope: "local" }));
  }

  /* --- scritture: dopo il successo si rilegge il dato, così la risposta ha la stessa forma del provider locale --- */
  async createDraft(i: Args<"createDraft">[0]) { return this.getProposal((await this.call("createDraft", i)) as string); }
  async updateDraft(id: string, i: Args<"updateDraft">[1]) { await this.call("updateDraft", id, i); return this.getProposal(id); }
  async submitProposal(id: string) { await this.call("submitProposal", id); return this.getProposal(id); }
  async toggleSupport(id: string) { await this.call("toggleSupport", id); return this.getProposal(id); }
  async changeStatus(id: string, to: Args<"changeStatus">[1], reason: string) { await this.call("changeStatus", id, to, reason); return this.getProposal(id); }
  async requestCollaboration(id: string, area: string, availability: string) { await this.call("requestCollaboration", id, area, availability); return this.getProposal(id); }
  async withdrawCollaboration(id: string) { await this.call("withdrawCollaboration", id); }
  async flag(type: "report" | "proposal", id: string, reason: Args<"flag">[2]) { await this.call("flag", type, id, reason); }
  async taskAction(id: string, a: "prendi" | "lascia" | "completa") {
    await this.call("taskAction", id, a);
    const i = (await this.listInitiatives()).find((x) => x.tasks.some((task) => task.id === id));
    if (!i) throw new AppError("not_found", "Contenuto non trovato o non disponibile.");
    return i;
  }
  async exportMyData() { return (await this.call("exportMyData")) as Ok<"exportMyData">; }
  async moderateProposal(id: string, d: Args<"moderateProposal">[1], reason: string) { await this.call("moderateProposal", id, d, reason); return this.getProposal(id); }
  async resolveFlag(id: string, accept: boolean, reason: string, hide = false) { await this.call("resolveFlag", id, accept, reason, hide); }
  async suspendAuthor(type: "report" | "proposal", id: string, days: number, reason: string) { await this.call("suspendAuthor", type, id, days, reason); }
  async createGroup(i: Args<"createGroup">[0], ids: string[]) { return this.getGroup((await this.call("createGroup", i, ids)) as string); }
  async addToGroup(g: string, r: string) { await this.call("addToGroup", g, r); }
  async removeFromGroup(r: string, reason: string) { await this.call("removeFromGroup", r, reason); }
  async assignReferent(p: string, r: string) { await this.call("assignReferent", p, r); return this.getProposal(p); }
  async reviewCollaboration(id: string, ok: boolean) { await this.call("reviewCollaboration", id, ok); }
  async createInitiative(p: string, i: Args<"createInitiative">[1]) { return this.getInitiative((await this.call("createInitiative", p, i)) as string); }
  async setStage(id: string, s: Args<"setStage">[1], reason: string, outcome?: string) { await this.call("setStage", id, s, reason, outcome); return this.getInitiative(id); }
  async addTask(id: string, title: string) { await this.call("addTask", id, title); return this.getInitiative(id); }
  async postUpdate(p: string, i: Args<"postUpdate">[1]) {
    const id = (await this.call("postUpdate", p, i)) as string;
    const u = (await this.getProposal(p)).updates.find((x) => x.id === id);
    if (!u) throw bad();
    return u;
  }
  async setRole(id: string, role: Args<"setRole">[1], reason: string) { await this.call("setRole", id, role, reason); }
  async setActive(id: string, active: boolean, reason: string) { await this.call("setActive", id, active, reason); }

  /** Scritture: chiama la funzione SQL con argomenti verificati e controlla il tipo della risposta. */
  async call(method: string, ...args: unknown[]): Promise<unknown> {
    const m = RPC_MAP[method]; if (!m) throw new NotReadyError(method);
    const a = m.args(...args); checkArgs(m.fn, a);
    const d = await this.rpcRaw(m.fn, a);
    if (m.ret === "uuid") { if (typeof d !== "string" || !UUID.test(d)) throw bad(); return d; }
    if (m.ret === "bool") { if (typeof d !== "boolean") throw bad(); return d; }
    if (m.ret === "json") return expectObj(d, ["profilo"]);
    return undefined;
  }
}

/** Costruisce un oggetto con la forma di PulseApi: ciò che non è implementato lancia un errore esplicito, mai un finto successo. */
export function createSupabaseApi(client: SupabaseLikeClient, redirectBase: string, allMethods: string[]): PulseApi {
  const real = new SupabaseApi(client, redirectBase) as unknown as Record<string, unknown>;
  return new Proxy({} as PulseApi, {
    get(_t, name: string) {
      if (name === "call" || name === "images" || name === "enrolling") return undefined;
      if (typeof real[name] === "function") return (real[name] as (...a: unknown[]) => unknown).bind(real);
      if (allMethods.includes(name)) return () => Promise.reject(new NotReadyError(name));
      return undefined;
    },
  });
}
