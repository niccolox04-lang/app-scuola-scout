import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  fetchPreferences, savePreferences, type NotificationPreferences,
} from '../../services/notificationService';
import {
  DELETION_WORD, fetchMyConsents, requestAccountDeletion, type ConsentEntry,
} from '../../services/accountService';
import { CONSENT_LABEL } from '../notifications/labels';
import { formatKickoff } from '../../lib/format';
import { LegalLinks } from '../legal/LegalLinks';
import './account.css';

export const NOTIFY_DOCUMENT_VERSION = '2026-12-06-v1';

const IN_APP: Array<[keyof NotificationPreferences, string]> = [
  ['inappAnnouncements', 'Comunicazioni in bacheca'],
  ['inappCallups', 'Convocazioni e cambi di partita'],
];
const EMAIL: Array<[keyof NotificationPreferences, string]> = [
  ['emailAnnouncements', 'Acconsento a ricevere per email le comunicazioni'],
  ['emailCallups', 'Acconsento a ricevere per email convocazioni e cambi di partita'],
  ['emailDecisions', 'Acconsento a ricevere per email le decisioni su ruoli, adesioni e pubblicazione'],
];

export function AccountPanel({
  client, onClose, onDeletionRequested,
}: { client: SupabaseClient; onClose: () => void; onDeletionRequested: () => void }) {
  return (
    <section className="sp-wrap" aria-labelledby="acc-title">
      <header className="sp-head">
        <h2 id="acc-title" className="sp-title">IL MIO ACCOUNT</h2>
        <button type="button" className="sp-close is-close" onClick={onClose}>Chiudi</button>
      </header>
      <Preferences client={client} />
      <div className="sp-block">
        <h3 className="sp-sub">Informative</h3>
        <LegalLinks />
      </div>
      <Deletion client={client} onRequested={onDeletionRequested} />
    </section>
  );
}

function Preferences({ client }: { client: SupabaseClient }) {
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [consents, setConsents] = useState<ConsentEntry[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let active = true;
    fetchPreferences(client)
      .then((p) => { if (active) setPrefs(p); })
      .catch((e: unknown) => { if (active) setLoadError(e instanceof Error ? e.message : 'Errore'); });
    return () => { active = false; };
  }, [client]);

  useEffect(() => {
    let active = true;
    fetchMyConsents(client).then((c) => { if (active) setConsents(c); }).catch(() => undefined);
    return () => { active = false; };
  }, [client, tick]);

  async function toggle(key: keyof NotificationPreferences, value: boolean) {
    if (!prefs) return;
    const previous = prefs;
    const next = { ...prefs, [key]: value };
    setPrefs(next);
    setBusy(true);
    setMsg(null);
    try {
      await savePreferences(client, next, NOTIFY_DOCUMENT_VERSION);
      setMsg({ ok: true, text: 'Preferenza salvata.' });
      setTick((n) => n + 1);
    } catch (e) {
      setPrefs(previous);
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Salvataggio non riuscito' });
    } finally {
      setBusy(false);
    }
  }

  const box = ([key, label]: [keyof NotificationPreferences, string]) => (
    <label key={key} className="acc-check">
      <input type="checkbox" checked={prefs?.[key] ?? false} disabled={busy || !prefs}
        onChange={(e) => toggle(key, e.target.checked)} />
      <span>{label}</span>
    </label>
  );

  if (loadError) return <p role="alert" className="sp-error">{loadError}</p>;
  if (!prefs) return <div className="ml-skeleton" aria-busy="true" aria-label="Caricamento preferenze" />;

  return (
    <>
      <div className="sp-block">
        <h3 className="sp-sub">Notifiche nell’app</h3>
        {IN_APP.map(box)}
        <p className="acc-note">Gli avvisi sul tuo account (ruoli, adesioni, pubblicazione) restano sempre attivi.</p>
      </div>
      <div className="sp-block">
        <h3 className="sp-sub">Email</h3>
        <p className="acc-note">
          L’invio delle email non è ancora attivo. La tua scelta viene registrata e varrà quando sarà configurato.
          Puoi revocarla in qualsiasi momento.
        </p>
        {EMAIL.map(box)}
      </div>
      {msg && <p role={msg.ok ? 'status' : 'alert'} className={msg.ok ? 'sp-ok' : 'sp-error'}>{msg.text}</p>}
      <div className="sp-block">
        <h3 className="sp-sub">Storico dei consensi</h3>
        {consents.length === 0 ? (
          <p className="acc-note">Nessun consenso facoltativo registrato.</p>
        ) : (
          <ul className="acc-log">
            {consents.map((c, i) => (
              <li key={`${c.createdAt}-${c.kind}-${i}`}>
                <span>{CONSENT_LABEL[c.kind] ?? c.kind}</span>
                <span className="acc-note">{c.action === 'grant' ? 'concesso' : 'revocato'} · {formatKickoff(c.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="acc-note">Pubblicazione e fotografia si gestiscono dall’Area giocatore.</p>
      </div>
    </>
  );
}

function Deletion({ client, onRequested }: { client: SupabaseClient; onRequested: () => void }) {
  const [open, setOpen] = useState(false);
  const [word, setWord] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await requestAccountDeletion(client, word.trim());
      onRequested();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Richiesta non riuscita');
      setBusy(false);
    }
  }

  return (
    <div className="sp-block acc-danger">
      <h3 className="sp-sub">Elimina il mio account</h3>
      <p className="acc-note">
        La richiesta nasconde subito profilo, fotografia e nickname agli altri e blocca l’uso dell’app.
        L’eliminazione definitiva viene eseguita da un amministratore; fino ad allora puoi annullare.
      </p>
      <ul className="acc-note acc-bullets">
        <li>Vengono cancellati: email, nickname, classe, scheda e foto, ruoli, presenze, pronostici, voti, notifiche.</li>
        <li>Restano senza il tuo nome: movimenti punti, registro di sicurezza, registro dei consensi e segnalazioni.</li>
      </ul>
      {!open ? (
        <button type="button" className="sp-close is-danger" onClick={() => setOpen(true)}>Voglio eliminare l’account</button>
      ) : (
        <>
          <label className="acc-note" htmlFor="acc-word">Per confermare scrivi {DELETION_WORD}</label>
          <input id="acc-word" className="sp-input" value={word} autoComplete="off" disabled={busy}
            onChange={(e) => setWord(e.target.value)} />
          <button type="button" className="acc-delete" disabled={busy || word.trim() !== DELETION_WORD} onClick={submit}>
            Invia la richiesta di eliminazione
          </button>
          <button type="button" className="sp-close" disabled={busy} onClick={() => { setOpen(false); setWord(''); }}>Annulla</button>
        </>
      )}
      {error && <p role="alert" className="sp-error">{error}</p>}
    </div>
  );
}
