import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { decideMfaStep } from './mfaDecision';
import { qrImageSrc } from './mfaQr';
import { isSixDigitCode } from '../checkin/code';
import './admin.css';

type Step =
  | { kind: 'loading' }
  | { kind: 'ok' }
  | { kind: 'challenge'; factorId: string }
  | { kind: 'enroll'; factorId: string; qr: string; secret: string }
  | { kind: 'error'; message: string };

// Blocca la console finché la sessione non è verificata con TOTP (D-019).
// La verifica reale avviene nel database: questo componente solo guida l'utente.
export function MfaGate({ client, children }: { client: SupabaseClient; children: ReactNode }) {
  const [step, setStep] = useState<Step>({ kind: 'loading' });
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const { data: aal, error: aalErr } = await client.auth.mfa.getAuthenticatorAssuranceLevel();
        if (aalErr) throw aalErr;
        const { data: factors, error: fErr } = await client.auth.mfa.listFactors();
        if (fErr) throw fErr;
        const verified = factors.totp.filter((f) => f.status === 'verified');
        const next = decideMfaStep({
          currentLevel: aal.currentLevel,
          hasVerifiedFactor: verified.length > 0,
        });
        if (!active) return;
        if (next === 'ok') {
          setStep({ kind: 'ok' });
        } else if (next === 'challenge') {
          setStep({ kind: 'challenge', factorId: verified[0].id });
        } else {
          // Rimuove i tentativi di registrazione incompleti prima di crearne uno nuovo
          for (const f of factors.totp.filter((x) => x.status !== 'verified')) {
            await client.auth.mfa.unenroll({ factorId: f.id });
          }
          const { data, error } = await client.auth.mfa.enroll({
            factorType: 'totp',
            friendlyName: 'CAV-FC amministratore',
          });
          if (error) throw error;
          if (active) {
            setStep({ kind: 'enroll', factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
          }
        }
      } catch (e: unknown) {
        if (active) setStep({ kind: 'error', message: e instanceof Error ? e.message : 'Errore MFA' });
      }
    })();
    return () => { active = false; };
  }, [client]);

  async function verify(factorId: string, e: FormEvent) {
    e.preventDefault();
    if (!isSixDigitCode(code) || busy) return;
    setBusy(true);
    setErr(null);
    try {
      const { error } = await client.auth.mfa.challengeAndVerify({ factorId, code });
      if (error) throw error;
      setStep({ kind: 'ok' });
    } catch (e2: unknown) {
      setErr(e2 instanceof Error ? e2.message : 'Codice non valido');
    } finally {
      setBusy(false);
      setCode('');
    }
  }

  if (step.kind === 'ok') return <>{children}</>;

  if (step.kind === 'loading') return <p role="status" className="ad-note">Verifica di sicurezza…</p>;

  if (step.kind === 'error') {
    return <p role="alert" className="ad-error">Verifica a due fattori non disponibile: {step.message}</p>;
  }

  if (step.kind === 'challenge') {
    return (
      <form className="ad-mfa" onSubmit={(e) => verify(step.factorId, e)} noValidate>
        <h3 className="ad-sub">Verifica a due fattori</h3>
        <p className="ad-note">Inserisci il codice a 6 cifre dell’app di autenticazione.</p>
        <input className="ad-input ad-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6}
          value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} aria-label="Codice TOTP" />
        <button className="ad-submit" type="submit" disabled={!isSixDigitCode(code) || busy}>VERIFICA</button>
        {err && <p role="alert" className="ad-error">{err}</p>}
      </form>
    );
  }

  // enroll
  return (
    <form className="ad-mfa" onSubmit={(e) => verify(step.factorId, e)} noValidate>
      <h3 className="ad-sub">Attiva la verifica a due fattori</h3>
      <p className="ad-note">
        Scansiona il codice con un’app di autenticazione (per esempio Google Authenticator o Authy),
        poi inserisci il codice generato. Senza questa verifica la console resta bloccata.
      </p>
      <img className="ad-qr" alt="QR code per l’app di autenticazione"
        src={qrImageSrc(step.qr)} width={200} height={200} />
      <p className="ad-note">Chiave manuale: <code className="ad-code-text">{step.secret}</code></p>
      <input className="ad-input ad-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6}
        value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} aria-label="Codice TOTP" />
      <button className="ad-submit" type="submit" disabled={!isSixDigitCode(code) || busy}>ATTIVA</button>
      {err && <p role="alert" className="ad-error">{err}</p>}
      <p className="ad-note">
        Non sono ancora disponibili codici di recupero in app. Se perdi il dispositivo, contatta un altro
        amministratore: la procedura è descritta in docs/06-admin.md.
      </p>
    </form>
  );
}
