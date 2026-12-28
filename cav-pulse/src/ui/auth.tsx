import { useEffect, useMemo, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import type { PulseApi } from "../api";
import { checkPassword, STRENGTH_LABEL } from "../auth/passwords";
import { DEMO_PASSWORD } from "../auth/localAuth";
import { totpAt } from "../auth/totp";
import { SEDE_LABEL } from "../domain/labels";
import { SEDI } from "../domain/types";
import { go, Link, userMessageOf, useRoute } from "./kit";
import { LegalRouter } from "./legal";

function LegalPublic({ part }: { part: string }) {
  return (
    <div className="authwrap wide"><div className="brand" style={{ padding: "0 0 14px" }}><Link to="/accedi" className="brand" style={{ padding: 0 }}><span className="beat" aria-hidden>♥</span><span>CAV-Pulse</span></Link></div>
      <main id="main" tabIndex={-1} className="card authcard" style={{ outline: "none" }}><LegalRouter part={part} /><p style={{ marginTop: 24 }}><Link to="/accedi" className="btn ghost small">Torna all'accesso</Link></p></main></div>
  );
}

type Toast = (m: string, k?: "ok" | "err") => void;
interface P { api: PulseApi; toast: Toast; onDone: () => void }

/* ---------- Elementi comuni ---------- */
export function AField({ id, label, error, hint, children }: { id: string; label: string; error?: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className={`field ${error ? "has-error" : ""}`}>
      <label htmlFor={id}>{label}</label>{children}
      {hint && !error && <div className="hint" id={`${id}-h`}>{hint}</div>}
      {error && <div className="error" id={`${id}-e`} role="alert">{error}</div>}
    </div>
  );
}
export function PasswordInput({ id, value, onChange, auto, error, describedBy }: { id: string; value: string; onChange: (v: string) => void; auto: string; error?: boolean; describedBy?: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="pwbox">
      <input id={id} type={show ? "text" : "password"} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={auto} aria-invalid={error || undefined} aria-describedby={describedBy} spellCheck={false} autoCapitalize="none" required />
      <button type="button" className="pwtoggle" onClick={() => setShow((s) => !s)} aria-pressed={show} aria-label={show ? "Nascondi la password" : "Mostra la password"}>{show ? "Nascondi" : "Mostra"}</button>
    </div>
  );
}
export function Strength({ password, email }: { password: string; email?: string }) {
  const r = useMemo(() => checkPassword(password, { email }), [password, email]);
  if (!password) return <div className="hint" id="pw-h">Usa una frase lunga: almeno 12 caratteri. Non servono simboli strani, conta la lunghezza.</div>;
  return (
    <div id="pw-h" aria-live="polite">
      <div className={`meterbar s${r.ok ? r.score : 0}`} aria-hidden><i /><i /><i /><i /></div>
      <div className="strength-label"><b>{r.ok ? STRENGTH_LABEL[r.score] : STRENGTH_LABEL[0]}</b></div>
      <ul className="checks">{r.checks.map((c) => <li key={c.label} className={c.ok ? "ok" : ""}><span aria-hidden>{c.ok ? "✓" : "○"}</span> {c.label}<span className="sr">{c.ok ? " (soddisfatto)" : " (da soddisfare)"}</span></li>)}</ul>
    </div>
  );
}
function useSubmit(toast: Toast) {
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string>(""); const [fields, setFields] = useState<Record<string, string>>({});
  const run = async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
    setBusy(true); setErr(""); setFields({});
    try { return await fn(); }
    catch (e) { setErr(userMessageOf(e)); setFields((e as { fields?: Record<string, string> }).fields ?? {}); if ((e as { code?: string }).code === "rate_limited") toast(userMessageOf(e), "err"); }
    finally { setBusy(false); }
  };
  return { busy, err, fields, run, clear: () => { setErr(""); setFields({}); } };
}
const Err = ({ msg }: { msg: string }) => (msg ? <div className="alert err" role="alert">{msg}</div> : null);

function Shell({ title, lead, children, wide }: { title: string; lead?: ReactNode; children: ReactNode; wide?: boolean }) {
  return (
    <div className={`authwrap ${wide ? "wide" : ""}`}>
      <div className="brand" style={{ padding: "0 0 14px" }}><span className="beat" aria-hidden>♥</span><span>CAV-Pulse<small>Liceo Cavour · CAV Suite</small></span></div>
      <main id="main" tabIndex={-1} className="card authcard" style={{ outline: "none" }}>
        <h1 style={{ fontSize: "1.7rem" }}>{title}</h1>
        {lead && <p>{lead}</p>}
        {children}
      </main>
      <footer className="authfoot">
        <Link to="/legale/privacy">Privacy</Link><Link to="/legale/termini">Termini e regole</Link><Link to="/legale/cookie">Cookie</Link><Link to="/sicurezza">Sicurezza</Link>
      </footer>
    </div>
  );
}

/* ---------- Posta simulata (solo ambiente dimostrativo) ---------- */
function Mailbox({ api }: { api: PulseApi }) {
  const [, setN] = useState(0);
  useEffect(() => { const t = setInterval(() => setN((x) => x + 1), 1500); return () => clearInterval(t); }, []);
  const mails = api.mailbox();
  return (
    <details className="alert info mailbox" open={mails.length > 0}>
      <summary><b>Posta simulata</b> · {mails.length} messaggi (solo ambiente dimostrativo)</summary>
      <p style={{ color: "inherit", margin: "6px 0" }}>In questo ambiente le email non vengono inviate: compaiono qui. In produzione arriveranno nella casella reale.</p>
      {mails.length === 0 && <small>Nessun messaggio.</small>}
      {mails.map((m) => (
        <div className="mail" key={m.id}>
          <b>{m.subject}</b><small>a {m.to}</small>
          <div>{m.body}</div>
          {m.link && <a href={m.link}>Apri il collegamento del messaggio</a>}
        </div>
      ))}
      {mails.length > 0 && <button type="button" className="btn ghost small" onClick={() => { api.clearMailbox(); setN((x) => x + 1); }}>Svuota</button>}
    </details>
  );
}

/* ---------- Accesso ---------- */
function Login({ api, toast, onDone, onStage }: P & { onStage: (s: Stage) => void }) {
  const [email, setEmail] = useState(""); const [pw, setPw] = useState(""); const [unverified, setUnverified] = useState(false);
  const f = useSubmit(toast);
  const caps = api.authCapabilities();
  const [demo, setDemo] = useState<{ id: string; email: string; alias: string; role: string }[]>([]);
  useEffect(() => { if (caps.simulated) api.demoLoginInfo().then(setDemo); }, [api, caps.simulated]);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setUnverified(false);
    if (!email.trim() || !pw) { return void f.run(async () => { throw Object.assign(new Error(), { message: "Inserisci email e password." }); }); }
    const r = await f.run(() => api.login(email, pw));
    if (!r) return;
    if (r.kind === "ok") { onDone(); go("/"); } else onStage({ kind: r.kind, pending: r.pending, email });
  };
  return (
    <Shell title="Accedi" lead="Entra con il tuo account CAV-Pulse.">
      <form onSubmit={submit} noValidate aria-describedby={f.err ? "login-err" : undefined}>
        <div id="login-err"><Err msg={f.err} /></div>
        {f.err.includes("confermare") && !unverified && <div className="row" style={{ marginBottom: 12 }}><button type="button" className="btn ghost small" onClick={async () => { await api.resendVerification(email).catch(() => null); toast("Se l'account esiste, riceverai un nuovo collegamento."); setUnverified(true); }}>Invia di nuovo il collegamento di conferma</button></div>}
        <AField id="l-email" label="Email"><input id="l-email" type="email" autoComplete="username" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoCapitalize="none" spellCheck={false} /></AField>
        <AField id="l-pw" label="Password"><PasswordInput id="l-pw" value={pw} onChange={setPw} auto="current-password" /></AField>
        <div className="row between" style={{ marginBottom: 14 }}><Link to="/password-dimenticata">Password dimenticata?</Link></div>
        <button className="btn" style={{ width: "100%" }} disabled={f.busy}>{f.busy ? "Controllo…" : "Accedi"}</button>
      </form>
      {caps.registration && <p style={{ marginTop: 16 }}>Non hai un account? <Link to="/registrati">Registrati</Link></p>}
      {caps.simulated && <div className="alert info" role="note"><b>Ambiente dimostrativo.</b> L'accesso funziona come in produzione (conferma email, blocco dei tentativi, secondo fattore) ma vive nel browser: <b>non è sicuro e non va usato con dati reali</b>.</div>}
      {caps.simulated && <details className="demobox"><summary>Account di prova</summary>
        <p>Password per tutti: <code>{DEMO_PASSWORD}</code>. Il personale deve configurare il secondo fattore al primo accesso.</p>
        <ul>{demo.map((d) => <li key={d.email}><button type="button" className="linklike" onClick={() => { setEmail(d.email); setPw(DEMO_PASSWORD); }}>{d.alias}</button> <small>({d.role})</small></li>)}</ul>
        <small>Cliccando un nome compili i campi: devi comunque premere Accedi.</small>
      </details>}
      {caps.simulated && <Mailbox api={api} />}
    </Shell>
  );
}

/* ---------- Registrazione ---------- */
function Register({ api, toast }: P) {
  const [v, setV] = useState({ email: "", pw: "", pw2: "", sede: "", terms: false });
  const [done, setDone] = useState(false); const f = useSubmit(toast);
  const [local, setLocal] = useState<Record<string, string>>({});
  const set = (k: string, x: string | boolean) => setV((s) => ({ ...s, [k]: x }));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const l: Record<string, string> = {};
    if (v.pw !== v.pw2) l.pw2 = "Le due password non coincidono.";
    if (!v.sede) l.sede = "Scegli la tua sede.";
    if (!v.terms) l.terms = "Conferma di aver letto informativa e regole.";
    setLocal(l); if (Object.keys(l).length) return;
    const ok = await f.run(async () => { await api.register(v.email, v.pw, v.sede, v.terms); return true; });
    if (ok) setDone(true);
  };
  const fe = { ...f.fields, ...local };
  if (done) return (
    <Shell title="Controlla la tua email" lead={<>Se l'indirizzo <b>{v.email.trim().toLowerCase()}</b> può essere registrato, ti abbiamo mandato un collegamento di conferma valido 24 ore. Finché non lo apri non puoi accedere.</>}>
      <p>Non lo trovi? Guarda anche la posta indesiderata, poi puoi <button type="button" className="linklike" onClick={async () => { await api.resendVerification(v.email).catch((e) => toast(userMessageOf(e), "err")); toast("Richiesta inviata."); }}>chiederne uno nuovo</button>.</p>
      {api.authCapabilities().simulated && <Mailbox api={api} />}
      <p><Link to="/accedi">Vai all'accesso</Link></p>
    </Shell>
  );
  return (
    <Shell title="Crea il tuo account" lead="Servono solo email, password e sede. Il tuo nome e la tua classe non vengono mai chiesti né mostrati: ti verrà assegnato un nome casuale.">
      <form onSubmit={submit} noValidate>
        <Err msg={f.err} />
        <AField id="r-email" label="Email" error={fe.email} hint="Usa l'indirizzo fornito dalla scuola, se previsto."><input id="r-email" type="email" autoComplete="email" inputMode="email" value={v.email} onChange={(e) => set("email", e.target.value)} aria-invalid={!!fe.email || undefined} aria-describedby={fe.email ? "r-email-e" : "r-email-h"} required autoCapitalize="none" spellCheck={false} /></AField>
        <AField id="r-pw" label="Password" error={fe.password}><PasswordInput id="r-pw" value={v.pw} onChange={(x) => set("pw", x)} auto="new-password" error={!!fe.password} describedBy="pw-h" /></AField>
        <Strength password={v.pw} email={v.email} />
        <AField id="r-pw2" label="Ripeti la password" error={fe.pw2}><PasswordInput id="r-pw2" value={v.pw2} onChange={(x) => set("pw2", x)} auto="new-password" error={!!fe.pw2} /></AField>
        <AField id="r-sede" label="Sede" error={fe.sede}><select id="r-sede" value={v.sede} onChange={(e) => set("sede", e.target.value)} aria-invalid={!!fe.sede || undefined}><option value="">Scegli…</option>{SEDI.filter((s) => s !== "non_pertinente").map((s) => <option key={s} value={s}>{SEDE_LABEL[s]}</option>)}</select></AField>
        <div className={`field ${fe.terms ? "has-error" : ""}`}>
          <label className="check"><input type="checkbox" checked={v.terms} onChange={(e) => set("terms", e.target.checked)} aria-invalid={!!fe.terms || undefined} /><span>Ho letto l'<Link to="/legale/privacy">informativa privacy</Link> e le <Link to="/legale/termini">regole di partecipazione</Link>.</span></label>
          {fe.terms && <div className="error" role="alert">{fe.terms}</div>}
        </div>
        <button className="btn" style={{ width: "100%" }} disabled={f.busy}>{f.busy ? "Creo l'account…" : "Crea account"}</button>
      </form>
      <p style={{ marginTop: 16 }}>Hai già un account? <Link to="/accedi">Accedi</Link></p>
    </Shell>
  );
}

/* ---------- Conferma email ---------- */
function Verify({ api }: P) {
  const { query } = useRoute(); const token = query.get("token") ?? "";
  const [state, setState] = useState<"wait" | "ok" | "err">("wait"); const [msg, setMsg] = useState("");
  useEffect(() => { if (!token) { setState("err"); setMsg("Collegamento incompleto."); return; } api.verifyEmail(token).then(() => setState("ok")).catch((e) => { setState("err"); setMsg(userMessageOf(e)); }); }, [api, token]);
  return (
    <Shell title={state === "ok" ? "Email confermata" : state === "err" ? "Conferma non riuscita" : "Controllo il collegamento…"}>
      {state === "ok" && <><div className="alert ok" role="status">Il tuo indirizzo è confermato. Ora puoi accedere.</div><Link to="/accedi" className="btn">Vai all'accesso</Link></>}
      {state === "err" && <><Err msg={msg} /><p>Puoi chiedere un nuovo collegamento dalla pagina di accesso.</p><Link to="/accedi" className="btn ghost">Torna all'accesso</Link></>}
    </Shell>
  );
}

/* ---------- Password dimenticata e reimpostazione ---------- */
function Forgot({ api, toast }: P) {
  const [email, setEmail] = useState(""); const [sent, setSent] = useState(false); const f = useSubmit(toast);
  const submit = async (e: FormEvent) => { e.preventDefault(); const ok = await f.run(async () => { await api.requestPasswordReset(email); return true; }); if (ok) setSent(true); };
  if (sent) return (
    <Shell title="Controlla la tua email" lead="Se esiste un account con quell'indirizzo, riceverai un collegamento per scegliere una nuova password. Vale 30 minuti e si usa una sola volta. La risposta è la stessa in ogni caso, per proteggere la privacy di tutti.">
      {api.authCapabilities().simulated && <Mailbox api={api} />}<p><Link to="/accedi">Torna all'accesso</Link></p>
    </Shell>
  );
  return (
    <Shell title="Password dimenticata" lead="Scrivi l'email del tuo account: ti mandiamo un collegamento per sceglierne una nuova.">
      <form onSubmit={submit} noValidate><Err msg={f.err} />
        <AField id="f-email" label="Email" error={f.fields.email}><input id="f-email" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoCapitalize="none" /></AField>
        <button className="btn" style={{ width: "100%" }} disabled={f.busy}>{f.busy ? "Invio…" : "Invia il collegamento"}</button>
      </form>
      <p style={{ marginTop: 16 }}><Link to="/accedi">Torna all'accesso</Link></p>
    </Shell>
  );
}

function Reset({ api, toast }: P) {
  const { query } = useRoute(); const token = query.get("token") ?? "";
  const [valid, setValid] = useState<boolean | null>(null); const [pw, setPw] = useState(""); const [pw2, setPw2] = useState(""); const [done, setDone] = useState(false); const [mm, setMm] = useState("");
  const f = useSubmit(toast);
  useEffect(() => { api.resetTokenValid(token).then(setValid); }, [api, token]);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); if (pw !== pw2) { setMm("Le due password non coincidono."); return; } setMm("");
    const ok = await f.run(async () => { await api.resetPassword(token, pw); return true; }); if (ok) setDone(true);
  };
  if (valid === null) return <Shell title="Controllo il collegamento…"><div className="skeletons"><div className="skeleton" /></div></Shell>;
  if (done) return <Shell title="Password cambiata"><div className="alert ok" role="status">Fatto. Per sicurezza tutti gli accessi aperti sono stati chiusi.</div><Link to="/accedi" className="btn">Accedi con la nuova password</Link></Shell>;
  if (!valid) return <Shell title="Collegamento non valido"><Err msg="Il collegamento è scaduto o è già stato usato." /><Link to="/password-dimenticata" className="btn">Chiedine uno nuovo</Link></Shell>;
  return (
    <Shell title="Scegli una nuova password">
      <form onSubmit={submit} noValidate><Err msg={f.err} />
        <AField id="n-pw" label="Nuova password" error={f.fields.password}><PasswordInput id="n-pw" value={pw} onChange={setPw} auto="new-password" describedBy="pw-h" /></AField>
        <Strength password={pw} />
        <AField id="n-pw2" label="Ripeti la nuova password" error={mm}><PasswordInput id="n-pw2" value={pw2} onChange={setPw2} auto="new-password" error={!!mm} /></AField>
        <button className="btn" style={{ width: "100%" }} disabled={f.busy}>{f.busy ? "Salvo…" : "Salva la nuova password"}</button>
      </form>
    </Shell>
  );
}

/* ---------- Secondo fattore ---------- */
export type Stage = { kind: "mfa" | "enroll"; pending: string; email: string };

function Challenge({ api, toast, onDone, stage, back }: P & { stage: Stage; back: () => void }) {
  const [code, setCode] = useState(""); const f = useSubmit(toast);
  const submit = async (e: FormEvent) => { e.preventDefault(); const ok = await f.run(async () => { await api.completeMfa(stage.pending, code); return true; }); if (ok) { onDone(); go("/"); } };
  return (
    <Shell title="Verifica in due passaggi" lead="Apri la tua app di autenticazione e scrivi il codice a 6 cifre. In alternativa usa uno dei codici di recupero.">
      <form onSubmit={submit} noValidate><Err msg={f.err} />
        <AField id="m-code" label="Codice"><input id="m-code" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} autoFocus required spellCheck={false} /></AField>
        <button className="btn" style={{ width: "100%" }} disabled={f.busy}>Verifica</button>
      </form>
      <p style={{ marginTop: 16 }}><button type="button" className="linklike" onClick={back}>Annulla e torna all'accesso</button></p>
    </Shell>
  );
}

const group = (s: string) => s.replace(/(.{4})/g, "$1 ").trim();
export function SecretBox({ secret, uri }: { secret: string; uri: string }) {
  return (
    <div className="panel" style={{ marginBottom: 14 }}>
      <ol style={{ margin: "0 0 8px", paddingLeft: 20 }}>
        <li>Installa un'app di autenticazione (ad esempio Google Authenticator, Microsoft Authenticator o Aegis).</li>
        <li>Aggiungi un account con inserimento manuale e scrivi questa chiave:</li>
      </ol>
      <p><code className="secret" aria-label="Chiave di configurazione">{group(secret)}</code></p>
      <small>Impostazioni: a tempo, 6 cifre, 30 secondi. Sul telefono puoi anche <a href={uri}>aprire direttamente l'app</a>.</small>
    </div>
  );
}
export function Recovery({ codes, onOk }: { codes: string[]; onOk: () => void }) {
  const [saved, setSaved] = useState(false);
  return (
    <>
      <div className="alert info" role="note"><b>Salva questi codici di recupero.</b> Ognuno vale una volta sola e serve se perdi il telefono. Non verranno mostrati di nuovo.</div>
      <ul className="recovery">{codes.map((c) => <li key={c}><code>{c}</code></li>)}</ul>
      <div className="row"><button type="button" className="btn ghost small" onClick={() => navigator.clipboard?.writeText(codes.join("\n"))}>Copia</button></div>
      <label className="check" style={{ margin: "12px 0" }}><input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} /><span>Ho conservato i codici in un posto sicuro.</span></label>
      <button className="btn" disabled={!saved} onClick={onOk}>Continua</button>
    </>
  );
}

function Enroll({ api, toast, onDone, stage, back }: P & { stage: Stage; back: () => void }) {
  const [info, setInfo] = useState<{ secret: string; uri: string } | null>(null); const [code, setCode] = useState(""); const [codes, setCodes] = useState<string[] | null>(null); const f = useSubmit(toast);
  const [hint, setHint] = useState("");
  useEffect(() => { api.enrollStart(stage.pending).then(setInfo).catch((e) => toast(userMessageOf(e), "err")); }, [api, stage.pending, toast]);
  const submit = async (e: FormEvent) => { e.preventDefault(); const r = await f.run(() => api.enrollConfirm(stage.pending, code)); if (r) { if (r.length) setCodes(r); else { onDone(); go("/"); } } };
  if (codes) return <Shell title="Secondo fattore attivo"><Recovery codes={codes} onOk={() => { onDone(); go("/"); }} /></Shell>;
  return (
    <Shell title="Configura la verifica in due passaggi" lead="Per proteggere i dati di tutti, chi modera o coordina deve usare un secondo fattore. Serve una sola volta.">
      {info && <SecretBox secret={info.secret} uri={info.uri} />}
      <form onSubmit={submit} noValidate><Err msg={f.err} />
        <AField id="e-code" label="Codice a 6 cifre mostrato dall'app"><input id="e-code" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} required spellCheck={false} /></AField>
        <button className="btn" style={{ width: "100%" }} disabled={f.busy || !info}>Attiva</button>
      </form>
      {api.authCapabilities().simulated && <details className="demobox"><summary>Solo ambiente dimostrativo</summary>
        <p>Se non hai un'app a portata di mano, puoi generare qui un codice di prova.</p>
        <button type="button" className="btn ghost small" onClick={async () => { const s = api.demoPeekSecret(stage.pending); setHint(s ? await totpAt(s, Date.now()) : ""); }}>Mostra il codice di prova</button> {hint && <code className="secret">{hint}</code>}
      </details>}
      <p style={{ marginTop: 16 }}><button type="button" className="linklike" onClick={back}>Annulla</button></p>
    </Shell>
  );
}

/* ---------- Contenitore dei percorsi non autenticati ---------- */
export function AuthFlow({ api, toast, onDone, path }: P & { path: string }) {
  const [stage, setStage] = useState<Stage | null>(null);
  const props = { api, toast, onDone };
  if (stage) return stage.kind === "mfa" ? <Challenge {...props} stage={stage} back={() => setStage(null)} /> : <Enroll {...props} stage={stage} back={() => setStage(null)} />;
  const p = path.split("/").filter(Boolean)[0];
  if (p === "legale" || p === "sicurezza") return <LegalPublic part={p === "sicurezza" ? "sicurezza" : path.split("/").filter(Boolean)[1] ?? "privacy"} />;
  if (p === "registrati") return <Register {...props} />;
  if (p === "verifica") return <Verify {...props} />;
  if (p === "password-dimenticata") return <Forgot {...props} />;
  if (p === "reimposta") return <Reset {...props} />;
  return <Login {...props} onStage={setStage} />;
}
