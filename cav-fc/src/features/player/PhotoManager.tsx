import { useEffect, useState, type ChangeEvent } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getMyPhotoPath, removeMyPhoto, uploadMyPhoto } from '../../services/photoService';
import { ACCEPTED_INPUT_TYPES } from './photoRules';
import { PlayerPhoto } from './PlayerPhoto';
import '../team/teamops.css';

// Caricamento della fotografia del profilo. Richiede il consenso: senza, il database rifiuta il file.
export function PhotoManager({ client, playerId, consent }: { client: SupabaseClient; playerId: string; consent: boolean }) {
  const [path, setPath] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    getMyPhotoPath(client)
      .then((p) => { if (active) { setPath(p); setLoaded(true); } })
      .catch((e: unknown) => { if (active) { setLoaded(true); setMsg({ ok: false, text: e instanceof Error ? e.message : 'Errore' }); } });
    return () => { active = false; };
  }, [client, consent]);

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || busy) return;
    setBusy(true);
    setMsg(null);
    try {
      setPath(await uploadMyPhoto(client, playerId, file));
      setMsg({ ok: true, text: 'Fotografia caricata. Resta privata finché non pubblichi il profilo.' });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Caricamento non riuscito' });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (busy || !window.confirm('Eliminare la fotografia?')) return;
    setBusy(true);
    setMsg(null);
    try {
      await removeMyPhoto(client);
      setPath(null);
      setMsg({ ok: true, text: 'Fotografia eliminata.' });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Eliminazione non riuscita' });
    } finally {
      setBusy(false);
    }
  }

  if (!consent) {
    return <p className="sp-meta">Per caricare una fotografia dai prima il consenso qui sopra.</p>;
  }

  return (
    <div className="sp-block">
      {path && <PlayerPhoto client={client} path={path} alt="La tua fotografia" />}
      {loaded && !path && <p className="sp-meta">Nessuna fotografia caricata.</p>}
      <label className="sp-close ph-file">
        {path ? 'SOSTITUISCI LA FOTO' : 'CARICA UNA FOTO'}
        <input type="file" accept={ACCEPTED_INPUT_TYPES.join(',')} disabled={busy} onChange={onFile} className="ph-input" />
      </label>
      {path && <button type="button" className="sp-close is-danger" disabled={busy} onClick={remove}>ELIMINA LA FOTO</button>}
      <p className="sp-meta">JPEG, PNG o WebP fino a 10 MB. L’immagine viene ridotta a 800 px e privata dei metadati prima del caricamento.</p>
      {msg && <p role={msg.ok ? 'status' : 'alert'} className={msg.ok ? 'sp-ok' : 'sp-error'}>{msg.text}</p>}
    </div>
  );
}
