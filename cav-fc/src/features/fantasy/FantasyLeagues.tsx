import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createLeague, fetchLeagues, joinLeague, leaveLeague, removeLeagueMember, type League } from '../../services/fantasyService';
import { MEDALS } from './charts';

export function FantasyLeagues({ client }: { client: SupabaseClient }) {
  const [leagues, setLeagues] = useState<League[] | null>(null);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => fetchLeagues(client).then(setLeagues).catch((e: unknown) => setMsg({ ok: false, text: e instanceof Error ? e.message : 'Errore' })), [client]);
  useEffect(() => { void load(); }, [load]);

  async function act(action: () => Promise<string | undefined | void>) {
    setBusy(true);
    setMsg(null);
    try {
      const text = await action();
      if (text) setMsg({ ok: true, text });
      await load();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Operazione non riuscita' });
    } finally {
      setBusy(false);
    }
  }

  const create = (e: FormEvent) => { e.preventDefault(); void act(async () => { const c = await createLeague(client, name); setName(''); return `Lega creata. Codice d’invito: ${c}`; }); };
  const join = (e: FormEvent) => {
    e.preventDefault();
    void act(async () => {
      const n = await joinLeague(client, code);
      if (n === null) return 'Codice non valido: controlla le lettere (non esistono O, I, 0, 1).';
      setCode('');
      return `Sei entrato in «${n}».`;
    });
  };

  return (
    <div className="fl-wrap">
      <p className="fx-note">Una lega è un gruppo di amici o di classe: vedete solo nickname, nome squadra e punti dei membri. Si entra con un codice di sei caratteri.</p>
      <div className="fl-forms">
        <form className="fx-card" onSubmit={create}>
          <h2 className="md-sub">Crea una lega</h2>
          <input className="sp-input" value={name} onChange={(e) => setName(e.target.value)} maxLength={30} placeholder="Nome (es. Quarta A)" aria-label="Nome della lega" />
          <button type="submit" className="sp-submit" disabled={busy || name.trim().length < 3}>CREA</button>
        </form>
        <form className="fx-card" onSubmit={join}>
          <h2 className="md-sub">Entra con un codice</h2>
          <input className="sp-input fl-code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={6} placeholder="ABC234" aria-label="Codice d’invito" autoCapitalize="characters" />
          <button type="submit" className="sp-submit" disabled={busy || code.trim().length !== 6}>ENTRA</button>
        </form>
      </div>
      {msg && <p role={msg.ok ? 'status' : 'alert'} className={msg.ok ? 'sp-ok' : 'sp-error'}>{msg.text}</p>}

      {!leagues && <div className="ml-skeleton" aria-busy="true" />}
      {leagues?.length === 0 && <p className="ml-empty">Non sei ancora in nessuna lega.</p>}
      {leagues?.map((l) => (
        <section key={l.id} className="fx-card" aria-label={`Lega ${l.name}`}>
          <header className="fl-head">
            <h2 className="md-sub">{l.name}</h2>
            {l.code && <button type="button" className="sp-close" onClick={() => void navigator.clipboard?.writeText(l.code!)} aria-label={`Copia il codice ${l.code}`}>Codice {l.code}</button>}
          </header>
          <ol className="fx-table">
            {l.members.map((m) => (
              <li key={m.nickname} className={m.mine ? 'is-mine' : undefined}>
                <span className="fx-pos">{MEDALS[m.rank - 1] ?? m.rank}</span>
                <span className="fx-who"><strong>{m.team ?? 'Nessuna squadra'}</strong><small>{m.nickname}</small></span>
                <span className="fx-pts">{Number(m.points)}</span>
                {l.owner && !m.mine && (
                  <button type="button" className="sp-close is-danger" disabled={busy} onClick={() => void act(() => removeLeagueMember(client, l.id, m.nickname).then(() => undefined))}>Rimuovi</button>
                )}
              </li>
            ))}
          </ol>
          <button type="button" className="sp-close is-danger" disabled={busy}
            onClick={() => { if (!l.owner || window.confirm('Chiudere la lega per tutti i membri?')) void act(() => leaveLeague(client, l.id).then(() => undefined)); }}>
            {l.owner ? 'Chiudi la lega' : 'Esci dalla lega'}
          </button>
        </section>
      ))}
    </div>
  );
}
