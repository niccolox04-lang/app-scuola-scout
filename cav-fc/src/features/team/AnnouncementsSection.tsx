import { useEffect, useState, type FormEvent } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  deleteAnnouncement, fetchAnnouncements, postAnnouncement, type Announcement,
} from '../../services/teamOpsService';
import { formatKickoff } from '../../lib/format';
import '../admin/admin.css';
import './teamops.css';

const AUTHOR_LABEL: Record<Announcement['authorRole'], string> = { captain: 'Capitano', coach: 'Coach', admin: 'Admin' };

// Bacheca delle comunicazioni. Il form compare solo con canPost; la scelta "tutti" solo con canPostAll.
// Le regole reali (chi scrive, a chi, limiti giornalieri) sono applicate dal database.
export function AnnouncementsSection({
  client, canPost, canPostAll,
}: { client: SupabaseClient; canPost: boolean; canPostAll: boolean }) {
  const [items, setItems] = useState<Announcement[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [audience, setAudience] = useState<'team' | 'all'>('team');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    fetchAnnouncements(client, 20)
      .then((r) => { if (active) { setItems(r); setError(null); } })
      .catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : 'Errore'); });
    return () => { active = false; };
  }, [client, tick]);

  const canSend = !busy && title.trim().length >= 3 && body.trim().length >= 3;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!canSend) return;
    setBusy(true);
    setMsg(null);
    try {
      await postAnnouncement(client, title, body, canPostAll ? audience : 'team');
      setTitle('');
      setBody('');
      setMsg({ ok: true, text: 'Comunicazione pubblicata.' });
      setTick((n) => n + 1);
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Pubblicazione non riuscita' });
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    if (!window.confirm('Eliminare questa comunicazione?')) return;
    setBusy(true);
    setMsg(null);
    try {
      await deleteAnnouncement(client, id);
      setTick((n) => n + 1);
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Eliminazione non riuscita' });
    } finally {
      setBusy(false);
    }
  }

  if (!canPost && !error && items !== null && items.length === 0) return null;

  return (
    <div className="ad-wrap">
      <h3 className="ad-sub">Comunicazioni</h3>
      {canPost && (
        <form className="ad-wrap" onSubmit={submit}>
          <input className="ad-input" aria-label="Titolo" placeholder="Titolo" maxLength={80}
            value={title} onChange={(e) => setTitle(e.target.value)} />
          <textarea className="to-area" aria-label="Testo" placeholder="Testo della comunicazione" maxLength={1000}
            value={body} onChange={(e) => setBody(e.target.value)} />
          {canPostAll ? (
            <select className="ad-input" aria-label="Destinatari" value={audience}
              onChange={(e) => setAudience(e.target.value as 'team' | 'all')}>
              <option value="team">Solo la squadra</option>
              <option value="all">Tutti gli utenti</option>
            </select>
          ) : (
            <p className="ad-note">Destinatari: la squadra.</p>
          )}
          <button type="submit" className="ad-submit" disabled={!canSend}>PUBBLICA</button>
        </form>
      )}
      {msg && <p role={msg.ok ? 'status' : 'alert'} className={msg.ok ? 'ad-ok' : 'ad-error'}>{msg.text}</p>}
      {error && <p role="alert" className="ad-error">{error}</p>}
      {items === null && !error && <p className="ad-note">Caricamento…</p>}
      {items !== null && items.length === 0 && <p className="ad-note">Nessuna comunicazione.</p>}
      {items !== null && items.length > 0 && (
        <ul className="to-list">
          {items.map((a) => (
            <li key={a.id} className="to-item">
              <div className="to-item-head">
                <strong>{a.title}</strong>
                <span className="to-badge">{a.audience === 'all' ? 'Per tutti' : 'Squadra'}</span>
              </div>
              <p className="to-text">{a.body}</p>
              <span className="ad-meta">{AUTHOR_LABEL[a.authorRole]}{a.authorNickname ? ` ${a.authorNickname}` : ''} · {formatKickoff(a.createdAt)}</span>
              {a.canDelete && (
                <div className="ad-actions">
                  <button type="button" className="ad-btn ad-btn--danger" disabled={busy} onClick={() => remove(a.id)}>Elimina</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
