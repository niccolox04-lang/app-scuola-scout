/**
 * Provider LOCALE. Fa da "server": ogni metodo risolve l'utente dalla sessione, applica i
 * permessi e salva in una transazione. L'accesso dimostrativo NON è un'autenticazione sicura.
 */
import { CONFIG } from "../config";
import { LocalAuth, type LoginResult, type Session } from "../auth/localAuth";
import { memoryKeyValue } from "../data/store";
import { isStaff } from "../domain/permissions";
import { SEDI } from "../domain/types";
import type { KeyValue, Store } from "../data/store";
import { AppError } from "../domain/errors";
import type { FlagReason, InitiativeStage, ProposalStatus, Role } from "../domain/types";
import { aiProposalDraft, aiRephrase, aiSuggestSolutions, aiSummarizeGroup } from "../services/ai";
import type { Ctx } from "../services/context";
import { dashboard } from "../services/dashboard";
import * as ini from "../services/initiatives";
import * as mod from "../services/moderation";
import * as prop from "../services/proposals";
import { deleteMyAccount, exportMyData, runRetention } from "../services/privacy";
import * as rep from "../services/reports";
import type { Filters } from "../services/reports";

const IS_TEST = (import.meta as { env?: { MODE?: string } }).env?.MODE === "test";
const SESSION_KEY = "cav-pulse:demo:session";

export class LocalApi {
  readonly auth: LocalAuth;
  constructor(private store: Store, private session: KeyValue, private now: () => number = Date.now, authKv: KeyValue = memoryKeyValue(), iterations?: number) {
    this.auth = new LocalAuth(authKv, now, iterations);
  }
  private device() {
    const ua = typeof navigator === "undefined" ? "" : navigator.userAgent;
    const os = /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Mac/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "Dispositivo";
    const br = /Edg\//.test(ua) ? "Edge" : /Firefox/.test(ua) ? "Firefox" : /Chrome/.test(ua) ? "Chrome" : /Safari/.test(ua) ? "Safari" : "Browser";
    return `${br} su ${os}`;
  }
  private openSession(x: Session | { profileId: string; aal: "demo" }) {
    const real = x.aal !== "demo" ? this.auth.createSession(x.profileId, this.device()) : null;
    this.session.setItem(SESSION_KEY, JSON.stringify({ userId: x.profileId, exp: this.now() + CONFIG.sessionHours * 3_600_000, aal: x.aal, sv: real?.sv ?? 0, sid: real?.sid ?? "" }));
    this.store.transaction((db) => { runRetention(db, this.now()); });
  }

  private ctx(db: import("../domain/types").Database): Ctx {
    const raw = this.session.getItem(SESSION_KEY);
    let s: { userId: string; exp: number; aal?: string; sv?: number; sid?: string } | null = null;
    try { s = raw ? JSON.parse(raw) : null; } catch { s = null; }
    if (!s || s.exp < this.now()) { this.session.removeItem(SESSION_KEY); throw new AppError("unauthenticated", "Sessione scaduta: accedi di nuovo."); }
    // Ruolo e stato si rileggono ad ogni operazione: la sessione non porta con sé permessi.
    const actor = db.profiles.find((p) => p.id === s!.userId);
    if (!actor || !actor.active) { this.session.removeItem(SESSION_KEY); throw new AppError("unauthenticated", "Account non attivo."); }
    // Sessioni reali: il personale ha bisogno del secondo fattore (aal2) e la sessione decade se la password cambia.
    if (s.aal === "demo" && !IS_TEST) { this.session.removeItem(SESSION_KEY); throw new AppError("unauthenticated", "Sessione non valida: accedi di nuovo."); }
    if (s.aal !== "demo") {
      if (!this.auth.sessionValid(actor.id, s.sv ?? -1, s.sid ?? "")) { this.session.removeItem(SESSION_KEY); throw new AppError("unauthenticated", "Sessione non più valida: accedi di nuovo."); }
      if (isStaff(actor.role) && s.aal !== "aal2") { this.session.removeItem(SESSION_KEY); throw new AppError("unauthenticated", "Per il personale serve la verifica in due passaggi."); }
    }
    return { db, actor, now: this.now() };
  }
  private write<T>(fn: (c: Ctx) => T): T { return this.store.transaction((db) => fn(this.ctx(db))); }
  private read<T>(fn: (c: Ctx) => T): T { return fn(this.ctx(this.store.read())); }
  private async aWrite<T>(fn: (c: Ctx) => Promise<T>): Promise<T> {
    const db = structuredClone(this.store.read());
    const out = await fn(this.ctx(db));
    this.store.transaction((real) => { Object.assign(real, db); });
    return out;
  }

  /* --- Accesso dimostrativo --- */
  async demoAccounts() { return this.store.read().profiles.filter((p) => p.demo && p.active && !p.id.startsWith("demo-extra")).map((p) => ({ id: p.id, alias: p.alias, role: p.role })); }
  /** SOLO PER I TEST: apre una sessione senza credenziali. Rifiutata fuori dai test; nessuna schermata la usa. */
  async devSignIn(profileId: string) {
    if (!IS_TEST) throw new AppError("forbidden", "Non disponibile.");
    const p = this.store.read().profiles.find((x) => x.id === profileId && x.demo && x.active && !x.id.startsWith("demo-extra"));
    if (!p) throw new AppError("unauthenticated", "Account dimostrativo non disponibile.");
    this.openSession({ profileId: p.id, aal: "demo" });
    return this.me();
  }
  /* --- Autenticazione (locale, simulata: vedi src/auth/localAuth.ts) --- */
  authCapabilities(): AuthCapabilities { return { simulated: true, registration: true, passwordReset: true, mfa: true, sessionList: true, sessionRevokeOne: true, recoveryCodes: true }; }
  demoEmailOf = (id: string) => `${id.replace("demo-", "")}@demo.cavpulse.invalid`;
  async demoLoginInfo() { return this.store.read().profiles.filter((p) => p.demo && p.active && !p.id.startsWith("demo-extra")).map((p) => ({ id: p.id, email: this.demoEmailOf(p.id), alias: p.alias, role: p.role })); }
  async register(email: string, password: string, sede: string, acceptTerms: boolean) {
    if (!acceptTerms) throw new AppError("invalid", "Per registrarti devi confermare di aver letto informativa e regole.", { terms: "Conferma di aver letto l'informativa e le regole." });
    if (!(SEDI as readonly string[]).includes(sede)) throw new AppError("invalid", "Scegli la tua sede.", { sede: "Scegli la sede." });
    await this.auth.register(email, password, () => {
      return this.store.transaction((db) => {
        let alias = "";
        do alias = `Studente ${1000 + Math.floor(Math.random() * 9000)}`; while (db.profiles.some((p) => p.alias === alias));
        const id = `u-${crypto.randomUUID()}`;
        db.profiles.push({ id, alias, role: "studente", sede: sede as never, active: true, suspendedUntil: null, createdAt: new Date(this.now()).toISOString(), demo: false });
        return id;
      });
    });
  }
  verifyEmail(token: string) { return this.auth.verifyEmail(token); }
  resendVerification(email: string) { return this.auth.resendVerification(email); }
  requestPasswordReset(email: string) { return this.auth.requestReset(email); }
  resetPassword(token: string, pw: string) { return this.auth.resetPassword(token, pw); }
  resetTokenValid(token: string) { return this.auth.resetTokenValid(token); }
  async login(email: string, password: string): Promise<{ kind: "ok" } | { kind: "mfa" | "enroll"; pending: string }> {
    const db = this.store.read();
    await this.auth.ensureDemo(email, db.profiles.find((p) => p.demo && p.active && !p.id.startsWith("demo-extra") && this.demoEmailOf(p.id) === email.trim().toLowerCase())?.id ?? null);
    const r: LoginResult = await this.auth.login(email, password, (id) => { const p = this.store.read().profiles.find((x) => x.id === id); return !p || !p.active ? null : isStaff(p.role); });
    if (r.kind === "session") { this.openSession(r); return { kind: "ok" }; }
    return r;
  }
  async completeMfa(pending: string, code: string) { this.openSession(await this.auth.completeMfa(pending, code)); }
  enrollStart(pending: string) { return this.auth.enrollStart(pending); }
  async enrollConfirm(pending: string, code: string) { const r = await this.auth.enrollConfirm(pending, code); this.openSession(r.session); return r.recovery; }
  /** Solo dimostrazione: mostra il codice di prova corrente per chi non ha un'app di autenticazione. */
  demoPeekSecret(pending: string) { return this.auth.peekSecret(pending); }
  private uid() { return this.read((c) => c.actor.id); }
  private sessionAal() { try { return (JSON.parse(this.session.getItem(SESSION_KEY) ?? "{}") as { aal?: string }).aal ?? "demo"; } catch { return "demo"; } }
  async accountInfo() { const id = this.uid(); return { ...(this.auth.info(id) ?? { email: null, emailVerified: false, mfaEnabled: false, recoveryLeft: 0, passwordSet: false, createdAt: 0 }), simulatedSession: this.sessionAal() === "demo" }; }
  async changePassword(cur: string, next: string) {
    const id = this.uid(); const sv = await this.auth.changePassword(id, cur, next, this.sid());
    const raw = JSON.parse(this.session.getItem(SESSION_KEY)!); raw.sv = sv; this.session.setItem(SESSION_KEY, JSON.stringify(raw));
  }
  mfaSetupStart() { return this.auth.mfaSetupStart(this.uid()); }
  mfaSetupConfirm(code: string) { return this.auth.mfaSetupConfirm(this.uid(), code); }
  async mfaDisable(password: string, code: string) {
    const id = this.uid(); if (isStaff(this.read((c) => c.actor.role))) throw new AppError("forbidden", "Per il personale la verifica in due passaggi è obbligatoria.");
    await this.auth.mfaDisable(id, password, code, this.sid());
    const raw = JSON.parse(this.session.getItem(SESSION_KEY)!); raw.sv = this.auth.sv(id); this.session.setItem(SESSION_KEY, JSON.stringify(raw));
  }
  mailbox() { return this.auth.outbox(); }
  clearMailbox() { this.auth.clearOutbox(); }

  async signOut() {
    try { const raw = JSON.parse(this.session.getItem(SESSION_KEY) ?? "{}") as { sid?: string }; if (raw.sid) this.auth.endSession(raw.sid); } catch { /* sessione già assente */ }
    this.session.removeItem(SESSION_KEY);
  }
  private sid() { try { return (JSON.parse(this.session.getItem(SESSION_KEY) ?? "{}") as { sid?: string }).sid ?? ""; } catch { return ""; } }
  async listSessions() { const id = this.uid(); return this.auth.listSessions(id, this.sid()); }
  async revokeSession(sid: string) { const id = this.uid(); if (sid === this.sid()) throw new AppError("invalid", "Per chiudere questa sessione usa Esci."); this.auth.revokeSession(id, sid); }
  async revokeOtherSessions() { const id = this.uid(); this.auth.revokeOthers(id, this.sid()); }
  async me() {
    try { return this.read((c) => ({ id: c.actor.id, alias: c.actor.alias, role: c.actor.role as Role, sede: c.actor.sede, suspendedUntil: c.actor.suspendedUntil })); }
    catch (e) { if (e instanceof AppError && e.code === "unauthenticated") return null; throw e; }
  }
  async resetDemo() { this.store.reset(); this.session.removeItem(SESSION_KEY); }

  /* --- Lettura pubblica --- */
  async dashboard(f?: Filters) { return this.read((c) => dashboard(c, f)); }
  async listGroups(f?: Filters) { return this.read((c) => mod.listGroups(c, f)); }
  async getGroup(id: string) { return this.read((c) => mod.getGroup(c, id)); }
  async listReports(f?: Filters) { return this.read((c) => rep.listPublicReports(c, f)); }
  async getReport(id: string) { return this.write((c) => rep.getReport(c, id)); }
  async listProposals(f?: Filters & { needsCollaborators?: boolean; sort?: "sostegno" | "recenti" }) { return this.read((c) => prop.listProposals(c, f)); }
  async getProposal(id: string) { return this.read((c) => prop.getProposal(c, id)); }
  async listInitiatives(f?: Filters) { return this.read((c) => ini.listInitiatives(c, f)); }
  async getInitiative(id: string) { return this.read((c) => ini.getInitiative(c, id)); }
  async listUpdates(kind?: "aggiornamento" | "risultato") { return this.read((c) => ini.listUpdates(c, kind)); }

  /* --- Studente --- */
  async createReport(i: rep.ReportInput) { return this.write((c) => rep.createReport(c, i)); }
  async similarReports(d: Parameters<typeof rep.similarToDraft>[1]) { return this.read((c) => rep.similarToDraft(c, d)); }
  async myReports() { return this.read((c) => rep.myReports(c)); }
  async withdrawReport(id: string) { return this.write((c) => rep.withdrawReport(c, id)); }
  async createDraft(i: prop.ProposalInput) { return this.write((c) => prop.createDraft(c, i)); }
  async updateDraft(id: string, i: prop.ProposalInput) { return this.write((c) => prop.updateDraft(c, id, i)); }
  async submitProposal(id: string) { return this.write((c) => prop.submitProposal(c, id)); }
  async myProposals() { return this.read((c) => prop.myProposals(c)); }
  async toggleSupport(id: string) { return this.write((c) => prop.toggleSupport(c, id)); }
  async changeStatus(id: string, to: ProposalStatus, reason: string) { return this.write((c) => prop.changeStatus(c, id, to, reason)); }
  async requestCollaboration(id: string, area: string, availability: string) { return this.write((c) => prop.requestCollaboration(c, id, area, availability)); }
  async withdrawCollaboration(id: string) { return this.write((c) => prop.withdrawCollaboration(c, id)); }
  async flag(type: "report" | "proposal", id: string, reason: FlagReason) { return this.write((c) => mod.flagContent(c, type, id, reason)); }
  async taskAction(id: string, a: "prendi" | "lascia" | "completa") { return this.write((c) => ini.taskAction(c, id, a)); }
  async exportMyData() { return this.read((c) => exportMyData(c)); }
  async deleteMyAccount() { const id = this.uid(); const r = this.write((c) => deleteMyAccount(c)); this.auth.deleteAccount(id); this.session.removeItem(SESSION_KEY); return r; }

  /* --- Moderazione --- */
  async queue() { return this.read((c) => mod.moderationQueue(c)); }
  async staffReports() { return this.read((c) => mod.staffReports(c)); }
  async staffProposals() { return this.read((c) => mod.staffProposals(c)); }
  async referents() { return this.read((c) => mod.listReferents(c)); }
  async moderateReport(id: string, d: mod.ReportDecision, reason: string, img = false) { return this.write((c) => mod.moderateReport(c, id, d, reason, img)); }
  async moderateProposal(id: string, d: "approva" | "respingi" | "nascondi", reason: string) { return this.write((c) => mod.moderateProposal(c, id, d, reason)); }
  async listFlags() { return this.read((c) => mod.listFlags(c)); }
  async resolveFlag(id: string, accept: boolean, reason: string, hide = false) { return this.write((c) => mod.resolveFlag(c, id, accept, reason, hide)); }
  async suspendAuthor(t: "report" | "proposal", id: string, days: number, reason: string) { return this.write((c) => mod.suspendAuthorOf(c, t, id, days, reason)); }
  async groupSuggestions() { return this.read((c) => mod.groupSuggestions(c)); }
  async createGroup(i: Parameters<typeof mod.createGroup>[1], ids: string[]) { return this.write((c) => mod.createGroup(c, i, ids)); }
  async addToGroup(g: string, r: string) { return this.write((c) => mod.addToGroup(c, g, r)); }
  async removeFromGroup(r: string, reason: string) { return this.write((c) => mod.removeFromGroup(c, r, reason)); }
  async assignReferent(p: string, r: string) { return this.write((c) => prop.assignReferent(c, p, r)); }
  async listCollaborations(p: string) { return this.read((c) => prop.listCollaborations(c, p)); }
  async reviewCollaboration(id: string, ok: boolean) { return this.write((c) => prop.reviewCollaboration(c, id, ok)); }

  /* --- Referente --- */
  async createInitiative(p: string, i: { title: string; description: string }) { return this.write((c) => ini.createInitiative(c, p, i)); }
  async setStage(id: string, s: InitiativeStage, reason: string, outcome?: string) { return this.write((c) => ini.setStage(c, id, s, reason, outcome)); }
  async addTask(id: string, t: string) { return this.write((c) => ini.addTask(c, id, t)); }
  async postUpdate(p: string, i: { kind: string; title: string; body: string }) { return this.write((c) => ini.postUpdate(c, p, i)); }

  /* --- Amministrazione --- */
  async users() { return this.read((c) => mod.listUsers(c)); }
  async setRole(id: string, role: Role, reason: string) { return this.write((c) => mod.setRole(c, id, role, reason)); }
  async setActive(id: string, a: boolean, reason: string) { return this.write((c) => mod.setActive(c, id, a, reason)); }
  async auditLog() { return this.read((c) => mod.listAudit(c)); }

  /* --- AI facoltativa --- */
  async aiRephrase(text: string) { return this.aWrite((c) => aiRephrase(c, text)); }
  async aiSummarize(groupId: string) { return this.aWrite((c) => aiSummarizeGroup(c, groupId)); }
  async aiSuggestSolutions(groupId: string) { return this.aWrite((c) => aiSuggestSolutions(c, groupId)); }
  async aiProposalDraft(reportId: string) { return this.aWrite((c) => aiProposalDraft(c, reportId)); }
}

/**
 * CONTRATTO dell'API: tutto ciò che l'interfaccia può chiamare. SupabaseApi deve soddisfare questo tipo
 * (il compilatore lo verifica). Le schermate di accesso dipendono solo da questo contratto: per passare a
 * Supabase Auth non va riscritta nessuna schermata, solo l'implementazione.
 */
export type PulseApi = { [K in keyof LocalApi]: LocalApi[K] };
export interface AuthCapabilities {
  /** true solo nell'ambiente locale: email simulate, account di prova, chiave del secondo fattore visibile. */
  simulated: boolean;
  /** modalità di registrazione consentite */
  registration: boolean;
  passwordReset: boolean;
  mfa: boolean;
  /** elenco dei dispositivi collegati */
  sessionList: boolean;
  /** chiusura di un singolo dispositivo */
  sessionRevokeOne: boolean;
  /** codici di recupero del secondo fattore */
  recoveryCodes: boolean;
}
