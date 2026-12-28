import { useEffect, useState, type FormEvent } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  DOCUMENT_VERSION, getMyPlayerProfile, saveMyPlayerProfile, setPhotoConsent, setPublication,
  withdrawParticipation, type MyPlayerProfile as Profile,
} from '../../services/playerService';
import {
  FEET, FOOT_LABEL, SECONDARY_ROLES, publishBlockers, validateProfileForm, type ProfileRaw,
} from './playerProfileForm';
import { PlayerCard } from './PlayerCard';
import { PhotoManager } from './PhotoManager';
import { removeMyPhoto } from '../../services/photoService';
import { ROLE_LABEL } from '../team/roles';

const EMPTY: ProfileRaw = { sportsName: '', secondaryRole: '', heightCm: '', preferredFoot: '', traits: '', bio: '' };

function toRaw(p: Profile): ProfileRaw {
  return {
    sportsName: p.sportsName ?? '',
    secondaryRole: p.secondaryRole ?? '',
    heightCm: p.heightCm === null ? '' : String(p.heightCm),
    preferredFoot: p.preferredFoot ?? '',
    traits: p.traits ?? '',
    bio: p.bio ?? '',
  };
}

export function MyPlayerProfile({ client, onWithdrawn }: { client: SupabaseClient; onWithdrawn: () => void }) {
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [raw, setRaw] = useState<ProfileRaw>(EMPTY);
  const [tick, setTick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);

  useEffect(() => {
    let active = true;
    setLoadError(null);
    getMyPlayerProfile(client)
      .then((p) => {
        if (!active) return;
        setProfile(p);
        if (p) setRaw(toRaw(p));
      })
      .catch((e: unknown) => { if (active) setLoadError(e instanceof Error ? e.message : 'Errore'); });
    return () => { active = false; };
  }, [client, tick]);

  // Restituisce true solo se l'operazione è riuscita
  async function run(action: () => Promise<void>, ok: string): Promise<boolean> {
    setBusy(true);
    setMsg(null);
    try {
      await action();
      setMsg({ ok: true, text: ok });
      setTick((n) => n + 1);
      return true;
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Operazione non riuscita' });
      return false;
    } finally {
      setBusy(false);
    }
  }

  if (loadError) return <p role="alert" className="ml-error">{loadError}</p>;
  if (profile === undefined) return <div className="ml-skeleton" aria-busy="true" aria-label="Caricamento profilo" />;
  if (profile === null) return <p className="ml-empty">Nessun profilo giocatore collegato.</p>;

  const parsed = validateProfileForm(raw);
  const previewName = parsed.ok && parsed.value.sportsName ? parsed.value.sportsName : profile.displayName;
  const blockers = publishBlockers({ sportsName: profile.sportsName, linked: true, confirmed: confirmPublish });

  function save(e: FormEvent) {
    e.preventDefault();
    if (!parsed.ok) { setMsg({ ok: false, text: parsed.error }); return; }
    run(() => saveMyPlayerProfile(client, parsed.value), 'Profilo salvato. Non è pubblico finché non lo pubblichi.');
  }

  return (
    <div className="pmp-wrap">
      <section className="pmp-block" aria-labelledby="pmp-official">
        <h3 id="pmp-official" className="sp-sub">Dati sportivi ufficiali</h3>
        <p className="sp-meta">
          Numero di maglia e ruolo principale sono verificati dallo staff e non si modificano qui.
          Maglia {profile.shirtNumber ?? '—'} · {profile.role ? ROLE_LABEL[profile.role] ?? profile.role : 'ruolo non assegnato'}
        </p>
      </section>

      <form className="pmp-block" onSubmit={save} noValidate>
        <h3 className="sp-sub">Il tuo profilo</h3>
        <input className="sp-input" value={raw.sportsName} maxLength={30} aria-label="Nome sportivo"
          placeholder="Nome sportivo (facoltativo)" disabled={busy}
          onChange={(e) => setRaw({ ...raw, sportsName: e.target.value })} />
        <div className="sp-row">
          <select className="sp-input" value={raw.secondaryRole} aria-label="Ruolo secondario" disabled={busy}
            onChange={(e) => setRaw({ ...raw, secondaryRole: e.target.value })}>
            <option value="">Ruolo secondario</option>
            {SECONDARY_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
          </select>
          <input className="sp-input" type="number" min={120} max={230} value={raw.heightCm} aria-label="Altezza in centimetri"
            placeholder="Altezza (cm)" disabled={busy} onChange={(e) => setRaw({ ...raw, heightCm: e.target.value })} />
        </div>
        <select className="sp-input" value={raw.preferredFoot} aria-label="Piede preferito" disabled={busy}
          onChange={(e) => setRaw({ ...raw, preferredFoot: e.target.value })}>
          <option value="">Piede preferito</option>
          {FEET.map((f) => <option key={f} value={f}>{FOOT_LABEL[f]}</option>)}
        </select>
        <input className="sp-input" value={raw.traits} maxLength={200} aria-label="Caratteristiche sportive"
          placeholder="Caratteristiche sportive (facoltativo)" disabled={busy}
          onChange={(e) => setRaw({ ...raw, traits: e.target.value })} />
        <textarea className="sp-input pmp-text" value={raw.bio} maxLength={400} aria-label="Presentazione personale"
          placeholder="Presentazione personale (facoltativa)" disabled={busy}
          onChange={(e) => setRaw({ ...raw, bio: e.target.value })} />
        <button type="submit" className="sp-submit" disabled={busy}>SALVA IL PROFILO</button>
      </form>

      <section className="pmp-block" aria-labelledby="pmp-preview">
        <h3 id="pmp-preview" className="sp-sub">Anteprima pubblica</h3>
        <PlayerCard detailed data={{
          name: previewName, number: profile.shirtNumber, role: profile.role,
          secondaryRole: parsed.ok ? parsed.value.secondaryRole : null,
          heightCm: parsed.ok ? parsed.value.heightCm : null,
          preferredFoot: parsed.ok ? parsed.value.preferredFoot : null,
          traits: parsed.ok ? parsed.value.traits : null,
          bio: parsed.ok ? parsed.value.bio : null,
        }} />
      </section>

      <section className="pmp-block" aria-labelledby="pmp-publish">
        <h3 id="pmp-publish" className="sp-sub">Pubblicazione nella sezione Squadra</h3>
        <p className="sp-meta">
          Stato: {profile.isPublished ? 'pubblicato' : 'privato, non visibile agli altri utenti'}
        </p>
        {!profile.isPublished && (
          <>
            <label className="ln-item">
              <input type="checkbox" checked={confirmPublish} disabled={busy}
                onChange={(e) => setConfirmPublish(e.target.checked)} />
              <span>Confermo di voler pubblicare il mio profilo giocatore nella sezione Squadra di CAV-FC.</span>
            </label>
            {blockers.length > 0 && <ul className="sp-meta pmp-blockers">{blockers.map((b) => <li key={b}>{b}</li>)}</ul>}
            <button type="button" className="sp-submit" disabled={busy || blockers.length > 0}
              onClick={() => run(() => setPublication(client, true, true), 'Profilo pubblicato nella sezione Squadra.')}>
              PUBBLICA IL MIO PROFILO
            </button>
          </>
        )}
        {profile.isPublished && (
          <button type="button" className="sp-close" disabled={busy}
            onClick={() => run(() => setPublication(client, false, false), 'Profilo nascosto dalla sezione Squadra.')}>
            NASCONDI IL MIO PROFILO
          </button>
        )}
      </section>

      <section className="pmp-block" aria-labelledby="pmp-photo">
        <h3 id="pmp-photo" className="sp-sub">Fotografia</h3>
        <label className="ln-item">
          <input type="checkbox" checked={profile.photoConsent} disabled={busy}
            onChange={(e) => {
              const grant = e.target.checked;
              run(async () => {
                // revocando il consenso la fotografia già caricata viene eliminata prima
                if (!grant) await removeMyPhoto(client);
                await setPhotoConsent(client, grant);
              }, grant ? 'Consenso alla fotografia registrato.' : 'Consenso alla fotografia revocato.');
            }} />
          <span>Autorizzo la pubblicazione di una fotografia del mio profilo (versione {DOCUMENT_VERSION}).</span>
        </label>
        <PhotoManager client={client} playerId={profile.playerId} consent={profile.photoConsent} />
      </section>

      <section className="pmp-block" aria-labelledby="pmp-withdraw">
        <h3 id="pmp-withdraw" className="sp-sub">Ritiro dalla funzionalità</h3>
        <p className="sp-meta">
          Ritirandoti il profilo smette di comparire, i dati facoltativi vengono cancellati e i consensi vengono revocati.
          Il record sportivo ufficiale dello staff resta, ma non è più collegato al tuo account.
        </p>
        <label className="ln-item">
          <input type="checkbox" checked={confirmWithdraw} disabled={busy}
            onChange={(e) => setConfirmWithdraw(e.target.checked)} />
          <span>Ho capito e voglio ritirarmi.</span>
        </label>
        <button type="button" className="sp-close is-danger" disabled={busy || !confirmWithdraw}
          onClick={async () => {
            const done = await run(async () => {
              // elimina prima l'eventuale fotografia, così non restano file orfani nello storage
              await removeMyPhoto(client).catch(() => undefined);
              await withdrawParticipation(client);
            }, 'Adesione ritirata.');
            if (done) onWithdrawn();
          }}>
          RITIRA LA MIA ADESIONE
        </button>
      </section>

      {msg && <p role={msg.ok ? 'status' : 'alert'} className={msg.ok ? 'sp-ok' : 'sp-error'}>{msg.text}</p>}
    </div>
  );
}
