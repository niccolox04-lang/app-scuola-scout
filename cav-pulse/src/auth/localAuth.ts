/**
 * Autenticazione LOCALE di dimostrazione. Riproduce il comportamento di un provider reale (verifica email,
 * recupero password, blocco dei tentativi, secondo fattore TOTP, revoca delle sessioni) ma gira nel browser:
 * NON è un sistema sicuro per dati reali. In produzione questa classe è sostituita da Supabase Auth.
 * Le email non vengono inviate: finiscono nella "posta simulata" visibile solo in ambiente dimostrativo.
 */
import { AUTH } from "../config";
import type { KeyValue } from "../data/store";
import { AppError, invalid } from "../domain/errors";
import { pbkdf2, randomBytes, randomToken, safeEqual, bytesToB64u, b64uToBytes, sha256 } from "./crypto";
import { checkPassword, isEmail, normalizeEmail } from "./passwords";
import { hashRecovery, newRecoveryCodes, newSecret, otpauthUri, verifyTotp } from "./totp";

const KEY = "cav-pulse:demo:auth";
export const DEMO_PASSWORD = "Demo-Cavour-2026";

interface Mfa { secret: string; enabled: boolean; lastCounter: number; recovery: string[] }
interface Account {
  profileId: string; email: string; hash: string; salt: string; iter: number; verified: boolean; createdAt: number;
  sv: number; mfa: Mfa | null; verifyTok?: { h: string; exp: number }; resetTok?: { h: string; exp: number }; demo?: boolean;
}
export interface Mail { id: string; to: string; subject: string; body: string; link: string | null; at: number }
interface Pending { id: string; profileId: string; stage: "challenge" | "enroll"; exp: number; secret?: string }
export interface SessionRecord { id: string; profileId: string; sv: number; createdAt: number; device: string }
interface State { accounts: Account[]; outbox: Mail[]; hits: Record<string, number[]>; pending: Pending[]; sessions: SessionRecord[] }

export type LoginResult =
  | { kind: "session"; profileId: string; aal: "aal1" | "aal2"; sv: number }
  | { kind: "mfa"; pending: string }
  | { kind: "enroll"; pending: string };
export type Session = { profileId: string; aal: "aal1" | "aal2"; sv: number };

const GENERIC_LOGIN = "Email o password non corretti.";

export class LocalAuth {
  constructor(private kv: KeyValue, private now: () => number = Date.now, private iterations: number = AUTH.passwordIterations) {}

  private load(): State {
    try { const raw = this.kv.getItem(KEY); if (raw) { const st = JSON.parse(raw) as State; st.sessions ??= []; return st; } } catch { /* ripartenza pulita */ }
    return { accounts: [], outbox: [], hits: {}, pending: [], sessions: [] };
  }
  private save(s: State) { this.kv.setItem(KEY, JSON.stringify(s)); }
  private tx<T>(fn: (s: State) => T): T { const s = this.load(); const r = fn(s); this.save(s); return r; }
  private async txA<T>(fn: (s: State) => Promise<T>): Promise<T> { const s = this.load(); try { return await fn(s); } finally { this.save(s); } }

  private hit(s: State, key: string, max: number, windowMs: number): boolean {
    const t = this.now();
    const arr = (s.hits[key] ?? []).filter((x) => x > t - windowMs);
    if (arr.length >= max) { s.hits[key] = arr; return false; }
    arr.push(t); s.hits[key] = arr; return true;
  }
  private wait(s: State, key: string, windowMs: number) { const first = (s.hits[key] ?? [])[0] ?? this.now(); return Math.max(1, Math.ceil((first + windowMs - this.now()) / 60_000)); }
  private mail(s: State, to: string, subject: string, body: string, link: string | null) {
    s.outbox.unshift({ id: randomToken().slice(0, 10), to, subject, body, link, at: this.now() });
    s.outbox = s.outbox.slice(0, 30);
  }
  private async hashPw(pw: string) { const salt = randomBytes(16); return { salt: bytesToB64u(salt), hash: await pbkdf2(pw, salt, this.iterations), iter: this.iterations }; }
  private async pwOk(a: Account, pw: string) { return safeEqual(await pbkdf2(pw, b64uToBytes(a.salt), a.iter), a.hash); }
  private find(s: State, email: string) { const e = normalizeEmail(email); return s.accounts.find((a) => a.email === e); }
  private mkToken(minutes: number) { const raw = randomToken(); return { raw, make: async () => ({ h: await sha256(raw), exp: this.now() + minutes * 60_000 }) }; }
  private link(path: string, token: string) { return `#/${path}?token=${encodeURIComponent(token)}`; }

  /* --- Registrazione --- */
  validateRegistration(email: string, password: string) {
    const fields: Record<string, string> = {};
    const e = normalizeEmail(email);
    if (!isEmail(e)) fields.email = "Inserisci un indirizzo email valido.";
    else if (AUTH.allowedEmailDomains.length && !AUTH.allowedEmailDomains.some((d) => e.endsWith("@" + d))) fields.email = "Usa l'indirizzo email fornito dalla scuola.";
    const pw = checkPassword(password, { email: e });
    if (!pw.ok) fields.password = pw.problems[0];
    if (Object.keys(fields).length) throw invalid("Controlla i campi evidenziati.", fields);
    return e;
  }

  /** Risposta identica sia se l'email è nuova sia se esiste già (nessuna enumerazione degli account). */
  async register(email: string, password: string, createProfile: () => string): Promise<void> {
    const e = this.validateRegistration(email, password);
    await this.txA(async (s) => {
      if (!this.hit(s, "reg:" + e, AUTH.registerMax, AUTH.registerWindowMs)) throw new AppError("rate_limited", `Troppi tentativi. Riprova tra ${this.wait(s, "reg:" + e, AUTH.registerWindowMs)} minuti.`);
      const existing = this.find(s, e);
      if (existing) {
        this.mail(s, e, "Hai già un account CAV-Pulse", "Qualcuno (forse tu) ha provato a registrarsi con questo indirizzo, ma un account esiste già. Se sei stato tu, accedi oppure usa \"Password dimenticata\". Se non sei stato tu, ignora questo messaggio.", null);
        return;
      }
      const t = this.mkToken(AUTH.verifyTokenMinutes);
      const pw = await this.hashPw(password);
      s.accounts.push({ profileId: createProfile(), email: e, ...pw, verified: false, createdAt: this.now(), sv: 1, mfa: null, verifyTok: await t.make() });
      this.mail(s, e, "Conferma il tuo indirizzo email", `Conferma l'indirizzo per attivare l'account. Il collegamento vale ${AUTH.verifyTokenMinutes / 60} ore e si usa una sola volta.`, this.link("verifica", t.raw));
    });
  }

  async verifyEmail(token: string): Promise<void> {
    await this.txA(async (s) => {
      const h = await sha256(token);
      const a = s.accounts.find((x) => x.verifyTok && safeEqual(x.verifyTok.h, h));
      if (!a || a.verifyTok!.exp < this.now()) throw invalid("Collegamento non valido o scaduto. Chiedine uno nuovo.");
      a.verified = true; a.verifyTok = undefined;
    });
  }

  async resendVerification(email: string): Promise<void> {
    await this.txA(async (s) => {
      const e = normalizeEmail(email);
      if (!this.hit(s, "ver:" + e, AUTH.resetMax, AUTH.resetWindowMs)) throw new AppError("rate_limited", "Troppe richieste. Riprova più tardi.");
      const a = this.find(s, e);
      if (!a || a.verified) return;
      const t = this.mkToken(AUTH.verifyTokenMinutes); a.verifyTok = await t.make();
      this.mail(s, e, "Conferma il tuo indirizzo email", "Ecco un nuovo collegamento per confermare l'indirizzo.", this.link("verifica", t.raw));
    });
  }

  /* --- Accesso --- */
  async ensureDemo(email: string, demoProfileId: string | null) {
    if (!demoProfileId) return;
    await this.txA(async (s) => {
      if (this.find(s, email)) return;
      s.accounts.push({ profileId: demoProfileId, email: normalizeEmail(email), ...(await this.hashPw(DEMO_PASSWORD)), verified: true, createdAt: this.now(), sv: 1, mfa: null, demo: true });
    });
  }

  async login(email: string, password: string, needsMfa: (profileId: string) => boolean | null): Promise<LoginResult> {
    const e = normalizeEmail(email);
    return this.txA(async (s) => {
      if (!this.hit(s, "login:" + e, AUTH.loginMax, AUTH.loginWindowMs)) throw new AppError("rate_limited", `Troppi tentativi. Riprova tra ${this.wait(s, "login:" + e, AUTH.loginWindowMs)} minuti.`);
      const a = this.find(s, e);
      // Anche con account inesistente si esegue un calcolo equivalente, per non rivelare l'esistenza dell'account dal tempo di risposta.
      const ok = a ? await this.pwOk(a, password) : (await pbkdf2(password, new Uint8Array(16), this.iterations), false);
      const need = a ? needsMfa(a.profileId) : null;
      if (!a || !ok || need === null) throw new AppError("unauthenticated", GENERIC_LOGIN);
      if (!a.verified) throw new AppError("unauthenticated", "Devi prima confermare l'indirizzo email. Controlla la posta o richiedi un nuovo collegamento.", { code: "unverified" });
      s.hits["login:" + e] = [];
      if (a.mfa?.enabled) return { kind: "mfa", pending: this.newPending(s, a.profileId, "challenge") };
      if (need) return { kind: "enroll", pending: this.newPending(s, a.profileId, "enroll") };
      return { kind: "session", profileId: a.profileId, aal: "aal1", sv: a.sv };
    });
  }
  private newPending(s: State, profileId: string, stage: Pending["stage"]) {
    s.pending = s.pending.filter((p) => p.exp > this.now() && p.profileId !== profileId);
    const id = randomToken(); s.pending.push({ id, profileId, stage, exp: this.now() + AUTH.pendingMfaMinutes * 60_000 }); return id;
  }
  private pend(s: State, id: string, stage: Pending["stage"]) {
    const p = s.pending.find((x) => safeEqual(x.id, id) && x.stage === stage && x.exp > this.now());
    if (!p) throw new AppError("unauthenticated", "Verifica scaduta: accedi di nuovo.");
    return p;
  }

  private async checkCode(s: State, a: Account, code: string): Promise<boolean> {
    if (!this.hit(s, "mfa:" + a.profileId, AUTH.mfaMax, AUTH.mfaWindowMs)) throw new AppError("rate_limited", `Troppi tentativi. Riprova tra ${this.wait(s, "mfa:" + a.profileId, AUTH.mfaWindowMs)} minuti.`);
    const m = a.mfa!;
    const c = await verifyTotp(m.secret, code, this.now(), m.lastCounter);
    if (c !== null) { m.lastCounter = c; s.hits["mfa:" + a.profileId] = []; return true; }
    const h = await hashRecovery(code), i = m.recovery.indexOf(h);
    if (i >= 0) { m.recovery.splice(i, 1); s.hits["mfa:" + a.profileId] = []; return true; }
    return false;
  }

  async completeMfa(pending: string, code: string): Promise<Session> {
    return this.txA(async (s) => {
      const p = this.pend(s, pending, "challenge"); const a = s.accounts.find((x) => x.profileId === p.profileId)!;
      if (!(await this.checkCode(s, a, code))) throw new AppError("unauthenticated", "Codice non corretto o scaduto.");
      s.pending = s.pending.filter((x) => x !== p);
      return { profileId: a.profileId, aal: "aal2" as const, sv: a.sv };
    });
  }

  /** Il personale deve configurare il secondo fattore prima del primo accesso. */
  async enrollStart(pending: string, accountLabel?: string) {
    return this.txA(async (s) => {
      const p = this.pend(s, pending, "enroll"); const a = s.accounts.find((x) => x.profileId === p.profileId)!;
      p.secret = newSecret();
      return { secret: p.secret, uri: otpauthUri(AUTH.issuer, accountLabel ?? a.email, p.secret) };
    });
  }
  async enrollConfirm(pending: string, code: string): Promise<{ session: Session; recovery: string[] }> {
    return this.txA(async (s) => {
      const p = this.pend(s, pending, "enroll"); const a = s.accounts.find((x) => x.profileId === p.profileId)!;
      if (!p.secret) throw invalid("Avvia prima la configurazione.");
      if (!this.hit(s, "mfa:" + a.profileId, AUTH.mfaMax, AUTH.mfaWindowMs)) throw new AppError("rate_limited", "Troppi tentativi. Riprova tra qualche minuto.");
      const c = await verifyTotp(p.secret, code, this.now());
      if (c === null) throw new AppError("invalid", "Codice non corretto. Controlla l'ora del telefono e riprova.");
      const recovery = newRecoveryCodes();
      a.mfa = { secret: p.secret, enabled: true, lastCounter: c, recovery: await Promise.all(recovery.map(hashRecovery)) };
      s.pending = s.pending.filter((x) => x !== p); s.hits["mfa:" + a.profileId] = [];
      return { session: { profileId: a.profileId, aal: "aal2" as const, sv: a.sv }, recovery };
    });
  }

  /* --- Account (sessione già valida) --- */
  /** Una sessione vale solo se esiste ancora il suo record e la versione coincide con quella dell'account. */
  sessionValid(profileId: string, sv: number, sid: string) {
    const s = this.load(); const a = s.accounts.find((x) => x.profileId === profileId);
    return !!a && a.sv === sv && s.sessions.some((r) => r.id === sid && r.profileId === profileId && r.sv === sv);
  }
  createSession(profileId: string, device: string): { sid: string; sv: number } {
    return this.tx((s) => {
      const a = s.accounts.find((x) => x.profileId === profileId)!;
      const mine = s.sessions.filter((r) => r.profileId === profileId);
      if (mine.length >= 8) s.sessions = s.sessions.filter((r) => r !== mine[0]); // al massimo 8 dispositivi: il più vecchio decade
      const rec = { id: randomToken().slice(0, 22), profileId, sv: a.sv, createdAt: this.now(), device: device.slice(0, 80) };
      s.sessions.push(rec); return { sid: rec.id, sv: a.sv };
    });
  }
  listSessions(profileId: string, current: string) { return this.load().sessions.filter((r) => r.profileId === profileId).sort((x, y) => y.createdAt - x.createdAt).map((r) => ({ id: r.id, device: r.device, createdAt: r.createdAt, current: r.id === current })); }
  revokeSession(profileId: string, sid: string) { this.tx((s) => { s.sessions = s.sessions.filter((r) => !(r.id === sid && r.profileId === profileId)); }); }
  revokeOthers(profileId: string, keep: string) { this.tx((s) => { s.sessions = s.sessions.filter((r) => r.profileId !== profileId || r.id === keep); }); }
  endSession(sid: string) { this.tx((s) => { s.sessions = s.sessions.filter((r) => r.id !== sid); }); }
  /** Cambio di credenziali: tutte le sessioni decadono, tranne (se indicata) quella da cui si agisce. */
  private bump(s: State, a: Account, keep?: string) {
    a.sv++; s.sessions = s.sessions.filter((r) => r.profileId !== a.profileId || (keep && r.id === keep));
    const k = s.sessions.find((r) => r.profileId === a.profileId); if (k) k.sv = a.sv;
  }
  sv(profileId: string) { return this.load().accounts.find((x) => x.profileId === profileId)?.sv ?? 0; }
  info(profileId: string) {
    const a = this.load().accounts.find((x) => x.profileId === profileId);
    return a ? { email: a.email, emailVerified: a.verified, mfaEnabled: !!a.mfa?.enabled, recoveryLeft: a.mfa?.recovery.length ?? 0, passwordSet: true, createdAt: a.createdAt } : null;
  }

  async changePassword(profileId: string, current: string, next: string, keepSid?: string): Promise<number> {
    return this.txA(async (s) => {
      const a = s.accounts.find((x) => x.profileId === profileId); if (!a) throw new AppError("unauthenticated", "Account non trovato.");
      if (!this.hit(s, "chg:" + profileId, AUTH.loginMax, AUTH.loginWindowMs)) throw new AppError("rate_limited", "Troppi tentativi. Riprova più tardi.");
      if (!(await this.pwOk(a, current))) throw invalid("La password attuale non è corretta.", { current: "Password attuale non corretta." });
      const pw = checkPassword(next, { email: a.email });
      if (!pw.ok) throw invalid(pw.problems[0], { next: pw.problems[0] });
      if (await this.pwOk(a, next)) throw invalid("La nuova password deve essere diversa da quella attuale.", { next: "Scegline una diversa." });
      Object.assign(a, await this.hashPw(next)); this.bump(s, a, keepSid);
      this.mail(s, a.email, "La tua password è stata cambiata", "Se non sei stato tu, reimposta subito la password e avvisa la moderazione.", null);
      return a.sv;
    });
  }

  async mfaSetupStart(profileId: string) {
    return this.txA(async (s) => {
      const a = s.accounts.find((x) => x.profileId === profileId); if (!a) throw new AppError("unauthenticated", "Account non trovato.");
      if (a.mfa?.enabled) throw invalid("La verifica in due passaggi è già attiva.");
      const secret = newSecret(); a.mfa = { secret, enabled: false, lastCounter: -1, recovery: [] };
      return { secret, uri: otpauthUri(AUTH.issuer, a.email, secret) };
    });
  }
  async mfaSetupConfirm(profileId: string, code: string): Promise<string[]> {
    return this.txA(async (s) => {
      const a = s.accounts.find((x) => x.profileId === profileId); if (!a?.mfa || a.mfa.enabled) throw invalid("Avvia prima la configurazione.");
      const c = await verifyTotp(a.mfa.secret, code, this.now());
      if (c === null) throw invalid("Codice non corretto. Controlla l'ora del telefono e riprova.", { code: "Codice non corretto." });
      const recovery = newRecoveryCodes();
      a.mfa = { ...a.mfa, enabled: true, lastCounter: c, recovery: await Promise.all(recovery.map(hashRecovery)) };
      return recovery;
    });
  }
  async mfaDisable(profileId: string, password: string, code: string, keepSid?: string) {
    await this.txA(async (s) => {
      const a = s.accounts.find((x) => x.profileId === profileId); if (!a?.mfa?.enabled) throw invalid("La verifica in due passaggi non è attiva.");
      if (!(await this.pwOk(a, password))) throw invalid("Password non corretta.", { password: "Password non corretta." });
      if (!(await this.checkCode(s, a, code))) throw invalid("Codice non corretto.", { code: "Codice non corretto." });
      a.mfa = null; this.bump(s, a, keepSid);
    });
  }

  /* --- Recupero password --- */
  async requestReset(email: string): Promise<void> {
    await this.txA(async (s) => {
      const e = normalizeEmail(email);
      if (!isEmail(e)) throw invalid("Inserisci un indirizzo email valido.", { email: "Indirizzo non valido." });
      if (!this.hit(s, "rst:" + e, AUTH.resetMax, AUTH.resetWindowMs)) throw new AppError("rate_limited", `Troppe richieste. Riprova tra ${this.wait(s, "rst:" + e, AUTH.resetWindowMs)} minuti.`);
      const a = this.find(s, e);
      if (!a) return; // stessa risposta: l'esistenza dell'account non si rivela
      const t = this.mkToken(AUTH.resetTokenMinutes); a.resetTok = await t.make();
      this.mail(s, e, "Reimposta la tua password", `Usa questo collegamento entro ${AUTH.resetTokenMinutes} minuti. Se non l'hai chiesto tu, ignora il messaggio: la password non cambia.`, this.link("reimposta", t.raw));
    });
  }
  async resetPassword(token: string, next: string): Promise<void> {
    await this.txA(async (s) => {
      const h = await sha256(token);
      const a = s.accounts.find((x) => x.resetTok && safeEqual(x.resetTok.h, h));
      if (!a || a.resetTok!.exp < this.now()) throw invalid("Collegamento non valido o scaduto. Chiedine uno nuovo.");
      const pw = checkPassword(next, { email: a.email });
      if (!pw.ok) throw invalid(pw.problems[0], { password: pw.problems[0] });
      Object.assign(a, await this.hashPw(next));
      a.resetTok = undefined; a.verified = true; this.bump(s, a); // tutte le sessioni aperte decadono
      s.hits["login:" + a.email] = [];
      this.mail(s, a.email, "La tua password è stata reimpostata", "Se non sei stato tu, contatta subito la moderazione.", null);
    });
  }
  /** Controlla il collegamento senza consumarlo (per mostrare subito un errore). */
  async resetTokenValid(token: string) { const s = this.load(); const h = await sha256(token); return s.accounts.some((x) => x.resetTok && safeEqual(x.resetTok.h, h) && x.resetTok.exp >= this.now()); }

  deleteAccount(profileId: string) { this.tx((s) => { s.accounts = s.accounts.filter((a) => a.profileId !== profileId); s.pending = s.pending.filter((p) => p.profileId !== profileId); s.sessions = s.sessions.filter((r) => r.profileId !== profileId); }); }
  accountIdByEmail(email: string) { return this.find(this.load(), email)?.profileId ?? null; }
  outbox() { return this.load().outbox; }
  clearOutbox() { this.tx((s) => { s.outbox = []; }); }
  /** Solo ambiente dimostrativo: permette di provare il flusso senza una casella email reale. */
  peekSecret(pending: string) { return this.load().pending.find((p) => p.id === pending)?.secret ?? null; }
}
