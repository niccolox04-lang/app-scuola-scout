import { useState, type FormEvent } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { setFancamPublic } from '../../services/fancamService';

export function FancamSwitch({ client }: { client: SupabaseClient }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function apply(on: boolean) {
    setBusy(true);
    setMsg(null);
    try {
      await setFancamPublic(client, on, note);
      setMsg({ ok: true, text: on ? 'Dirette consentite: ogni partita richiede comunque l’abilitazione dello staff.' : 'Dirette spente. Eventuali dirette in corso sono state interrotte.' });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Operazione non riuscita' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="ad-block" onSubmit={(e: FormEvent) => { e.preventDefault(); void apply(true); }}>
      <h3 className="ad-sub">Fan-Cam · interruttore generale</h3>
      <p className="ad-note">
        Spento per impostazione predefinita. Accendilo solo dopo aver raccolto autorizzazioni, liberatorie e informativa approvate dalla scuola.
        {' La trasmissione usa solo Supabase Realtime: video a scatti, senza audio e senza registrazione.'}
      </p>
      <input className="ad-input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300}
        placeholder="Autorizzazioni raccolte (almeno 20 caratteri)" aria-label="Autorizzazioni raccolte" />
      <div className="ad-row-main">
        <button type="submit" className="ad-btn" disabled={busy || note.trim().length < 20}>CONSENTI LE DIRETTE</button>
        <button type="button" className="ad-btn is-danger" disabled={busy} onClick={() => void apply(false)}>SPEGNI SUBITO</button>
      </div>
      {msg && <p role={msg.ok ? 'status' : 'alert'} className={msg.ok ? 'ad-ok' : 'ad-error'}>{msg.text}</p>}
    </form>
  );
}
