import { useEffect, useState, type FormEvent } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import * as auth from '../../services/authService';
import { CONSENT_VERSIONS } from '../../services/authService';
import { isInstitutionalEmail, normalizeEmail } from './domain';
import { passwordIssues, passwordStrength, passwordChecks, strengthLabel, generatePassword, loginDelaySeconds, MIN_PASSWORD_LENGTH } from './passwordPolicy';
import { Brand } from '../shell/Brand';
import '../shell/shell.css';
import { LegalDialog } from '../legal/LegalDialog';
import { LegalLinks } from '../legal/LegalLinks';
import type { LegalDoc } from '../legal/legalText';
import { TourDialog } from '../tour/TourDialog';
import { guestSteps } from '../tour/tourSteps';
import { useTour } from '../tour/useTour';
import './auth.css';

type Mode = 'login' | 'register' | 'forgot' | 'sent';
const COOLDOWN_SECONDS = 60;

function useCooldown() {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((l) => l - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  return { left, start: (seconds = COOLDOWN_SECONDS) => setLeft(seconds) };
}

function PasswordInput({
  id, value, onChange, autoComplete, label, forceVisible,
}: {
  id: string; value: string; onChange: (v: string) => void; autoComplete: string; label: string; forceVisible?: boolean;
}) {
  const [shown, setVisible] = useState(false);
  const [caps, setCaps] = useState(false);
  const visible = shown || !!forceVisible;
  return (
    <div className="auth-field">
      <label className="auth-label" htmlFor={id}>{label}</label>
      <div className="auth-password">
        <input
          id={id}
          className="auth-input"
          type={visible ? 'text' : 'password'}
          value={value}
          autoComplete={autoComplete}
          onChange={(e) => onChange(e.target.value)}
          onKeyUp={(e) => setCaps(e.getModifierState('CapsLock'))}
          onBlur={() => setCaps(false)}
          required
        />
        <button type="button" className="auth-toggle" onClick={() => setVisible((v) => !v)}
          aria-label={visible ? 'Nascondi password' : 'Mostra password'}>
          {visible ? 'Nascondi' : 'Mostra'}
        </button>
      </div>
      {caps && <p className="auth-hint auth-caps" role="status">Blocco maiuscole attivo</p>}
    </div>
  );
}

function Requirements({ password, email }: { password: string; email: string }) {
  const strength = passwordStrength(password);
  return (
    <div className="auth-req">
      <div className="auth-meter" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => <span key={i} className={i < strength ? `on s${strength}` : ''} />)}
      </div>
      <p className="auth-strength" role="status">{password ? `Robustezza: ${strengthLabel(strength)}` : 'Scegli una password lunga: una frase è meglio di una parola.'}</p>
      <ul className="auth-checks">
        {passwordChecks(password, email).map((c) => (
          <li key={c.label} className={c.ok ? 'ok' : ''}><span aria-hidden="true">{c.ok ? '✓' : '○'}</span> {c.label}<span className="sr-only">{c.ok ? ' — rispettato' : ' — da rispettare'}</span></li>
        ))}
      </ul>
    </div>
  );
}

function EmailInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="auth-field">
      <label className="auth-label" htmlFor="auth-email">Indirizzo istituzionale</label>
      <input
        id="auth-email"
        className="auth-input"
        type="email"
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="nome.cognome@lcavour.it"
        required
      />
    </div>
  );
}

function LoginForm({ client, onForgot }: { client: SupabaseClient; onForgot: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failures, setFailures] = useState(0);
  const cooldown = useCooldown();

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (cooldown.left > 0) return;
    setError(null);
    setBusy(true);
    try {
      await auth.signIn(client, email, password);
    } catch (err) {
      const n = failures + 1;
      setFailures(n);
      const wait = loginDelaySeconds(n);
      if (wait > 0) cooldown.start(wait);
      setError(err instanceof Error ? err.message : 'Accesso non riuscito.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="auth-form" onSubmit={submit} noValidate>
      <EmailInput value={email} onChange={setEmail} />
      <PasswordInput id="auth-password" label="Password" value={password}
        onChange={setPassword} autoComplete="current-password" />
      {error && <p className="auth-error" role="alert">{error}</p>}
      <button className="auth-submit" type="submit" disabled={busy || cooldown.left > 0}>
        {busy ? 'ACCESSO…' : cooldown.left > 0 ? `RIPROVA TRA ${cooldown.left}S` : 'ENTRA'}
      </button>
      <button className="auth-link" type="button" onClick={onForgot}>Ho dimenticato la password</button>
    </form>
  );
}

function RegisterForm({ client, onSent }: { client: SupabaseClient; onSent: (email: string) => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [privacyOk, setPrivacyOk] = useState(false);
  const [termsOk, setTermsOk] = useState(false);
  const [reveal, setReveal] = useState(false);
  const [legal, setLegal] = useState<LegalDoc | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const issues = password ? passwordIssues(password, email) : [];
  const canSubmit =
    isInstitutionalEmail(email) && issues.length === 0 &&
    password === confirm && privacyOk && termsOk && !busy;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setError(null);
    setBusy(true);
    try {
      await auth.signUp(client, email, password);
      onSent(normalizeEmail(email));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registrazione non riuscita.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="auth-form" onSubmit={submit} noValidate>
      <EmailInput value={email} onChange={setEmail} />
      {email && !isInstitutionalEmail(email) && (
        <p className="auth-error" role="alert">Usa il tuo indirizzo istituzionale @lcavour.it.</p>
      )}

      <PasswordInput id="auth-new-password" label={`Password (almeno ${MIN_PASSWORD_LENGTH} caratteri)`}
        value={password} onChange={(v) => { setPassword(v); setReveal(false); }} autoComplete="new-password" forceVisible={reveal} />
      <Requirements password={password} email={email} />
      <button type="button" className="auth-link auth-gen" onClick={() => { const p = generatePassword(); setPassword(p); setConfirm(p); setReveal(true); }}>
        Suggeriscimi una password sicura
      </button>
      {reveal && <p className="auth-hint">Password creata sul tuo dispositivo e già inserita in entrambi i campi: salvala in un posto sicuro (meglio un gestore di password).</p>}

      <PasswordInput id="auth-confirm" label="Conferma password" value={confirm}
        onChange={setConfirm} autoComplete="new-password" forceVisible={reveal} />
      {confirm && confirm !== password && (
        <p className="auth-error" role="alert">Le password non coincidono.</p>
      )}

      <label className="auth-check">
        <input type="checkbox" checked={privacyOk} onChange={(e) => setPrivacyOk(e.target.checked)} />
        <span>Ho letto l’informativa privacy (versione {CONSENT_VERSIONS.privacy}).</span>
      </label>
      <label className="auth-check">
        <input type="checkbox" checked={termsOk} onChange={(e) => setTermsOk(e.target.checked)} />
        <span>Accetto i termini di utilizzo (versione {CONSENT_VERSIONS.terms}).</span>
      </label>

      <div className="lg-links">
        <button type="button" className="lg-link" onClick={() => setLegal('privacy')}>Leggi l’informativa</button>
        <button type="button" className="lg-link" onClick={() => setLegal('terms')}>Leggi i termini</button>
      </div>
      {legal && <LegalDialog doc={legal} onClose={() => setLegal(null)} />}

      {error && <p className="auth-error" role="alert">{error}</p>}
      <button className="auth-submit" type="submit" disabled={!canSubmit}>
        {busy ? 'INVIO…' : 'CREA IL TUO ACCOUNT'}
      </button>
      <p className="auth-hint">
        Ti invieremo un’email per confermare il tuo account. Controlla anche la cartella Spam o Posta indesiderata.
      </p>
    </form>
  );
}

function ForgotForm({ client, onDone }: { client: SupabaseClient; onDone: () => void }) {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const cooldown = useCooldown();

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!isInstitutionalEmail(email) || busy || cooldown.left > 0) return;
    setBusy(true);
    await auth.requestPasswordReset(client, email);
    setBusy(false);
    cooldown.start();
    onDone();
  }

  return (
    <form className="auth-form" onSubmit={submit} noValidate>
      <EmailInput value={email} onChange={setEmail} />
      <p className="auth-hint">Se l’indirizzo è registrato, riceverai un’email con le istruzioni.</p>
      <button className="auth-submit" type="submit" disabled={!isInstitutionalEmail(email) || busy || cooldown.left > 0}>
        {cooldown.left > 0 ? `RIPROVA TRA ${cooldown.left}S` : 'INVIA ISTRUZIONI'}
      </button>
      <button className="auth-link" type="button" onClick={onDone}>Torna all’accesso</button>
    </form>
  );
}

function ConfirmationNotice({ client, email, onBack }: { client: SupabaseClient; email: string; onBack: () => void }) {
  const cooldown = useCooldown();
  const [note, setNote] = useState<string | null>(null);

  async function resend() {
    if (cooldown.left > 0) return;
    await auth.resendConfirmation(client, email);
    cooldown.start();
    setNote('Se l’account non è ancora confermato, riceverai una nuova email.');
  }

  return (
    <div className="auth-form">
      <h2 className="auth-title">Controlla la posta</h2>
      <p className="auth-ok">
        Abbiamo inviato un’email di conferma a un indirizzo istituzionale. Aprila e segui il link per attivare l’account.
      </p>
      <p className="auth-hint">Controlla anche la cartella Spam o Posta indesiderata. Le email possono impiegare qualche minuto.</p>
      {note && <p className="auth-ok" role="status">{note}</p>}
      <button className="auth-submit" type="button" onClick={resend} disabled={cooldown.left > 0}>
        {cooldown.left > 0 ? `REINVIA TRA ${cooldown.left}S` : 'REINVIA EMAIL'}
      </button>
      <button className="auth-link" type="button" onClick={onBack}>Torna all’accesso</button>
    </div>
  );
}

export function AuthScreen({ client }: { client: SupabaseClient }) {
  const [mode, setMode] = useState<Mode>('login');
  const [sentTo, setSentTo] = useState('');
  const tour = useTour('cavfc.tour.guest');

  return (
    <main className="auth-page">
      <section className="auth-hero">
        <Brand size={52} />
        <h1 className="auth-claim">Il campo<br /><em>è nostro.</em></h1>
        <p className="auth-lead">Partite, pronostici, presenze e classifica della squadra del Cavour. Riservato a chi ha un indirizzo @lcavour.it.</p>
        <ul className="auth-perks">
          <li><b>Live</b> cronaca, formazioni e Fan-Cam in diretta</li>
          <li><b>Fanta-Cav</b> costruisci la tua squadra e sfida le leghe</li>
          <li><b>Sicuro</b> solo @lcavour.it, dati protetti, nessuna pubblicità</li>
        </ul>
        <button type="button" className="tr-open" onClick={tour.show}>? Come funziona</button>
        {tour.open && <TourDialog steps={guestSteps()} onClose={tour.close} />}
      </section>
      <div className="auth-wrap">
        {mode === 'sent' && <ConfirmationNotice client={client} email={sentTo} onBack={() => setMode('login')} />}
        {(mode === 'login' || mode === 'register') && (
          <div className="auth-tabs" role="group" aria-label="Scegli l’operazione">
            <button type="button" className="auth-tab" aria-pressed={mode === 'login'} onClick={() => setMode('login')}>ACCEDI</button>
            <button type="button" className="auth-tab" aria-pressed={mode === 'register'} onClick={() => setMode('register')}>REGISTRATI</button>
          </div>
        )}
        {mode === 'login' && <LoginForm client={client} onForgot={() => setMode('forgot')} />}
        {mode === 'register' && (
          <RegisterForm client={client} onSent={(email) => { setSentTo(email); setMode('sent'); }} />
        )}
        {mode === 'forgot' && <ForgotForm client={client} onDone={() => setMode('login')} />}
        {mode !== 'register' && <LegalLinks />}
      </div>
    </main>
  );
}

export function NewPasswordForm({ client, onDone }: { client: SupabaseClient; onDone: () => void }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const issues = password ? passwordIssues(password, '') : [];
  const canSubmit = issues.length === 0 && password === confirm && !busy;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    try {
      await auth.updatePassword(client, password);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Aggiornamento non riuscito.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-wrap">
      <h2 className="auth-title">Nuova password</h2>
      <form className="auth-form" onSubmit={submit} noValidate>
        <PasswordInput id="new-password" label="Nuova password" value={password}
          onChange={setPassword} autoComplete="new-password" />
        <Requirements password={password} email="" />
        <PasswordInput id="new-password-confirm" label="Conferma nuova password" value={confirm}
          onChange={setConfirm} autoComplete="new-password" />
        {confirm && confirm !== password && (
          <p className="auth-error" role="alert">Le password non coincidono.</p>
        )}
        {error && <p className="auth-error" role="alert">{error}</p>}
        <button className="auth-submit" type="submit" disabled={!canSubmit}>SALVA PASSWORD</button>
      </form>
    </div>
  );
}
