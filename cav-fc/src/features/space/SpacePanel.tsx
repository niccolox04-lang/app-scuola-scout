import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAgenda, fetchMyStats, type AgendaItem, type MyStats } from '../../services/spaceService';
import { AGENDA_LABEL, badges, toIcs } from './space';
import { formatKickoff } from '../../lib/format';
import { FANTASY, FANCAM } from '../tour/tourSteps';
import './space.css';

type Tab = 'agenda' | 'stats' | 'help';

const FAQ: Array<[string, string]> = [
  ['Cos’è CAV-FC?', 'La piattaforma della squadra di calcio del Liceo Cavour: partite, presenze, pronostici, classifica e Fantacalcio. Si entra solo con la mail @lcavour.it.'],
  ['Come faccio punti?', 'Registrando la presenza al campo con il QR o il codice, indovinando i pronostici e votando il migliore in campo.'],
  ['Devo giocare per usare l’app?', 'No. Tutti possono tifare. Chi vuole giocare lo chiede dall’Area giocatore e un amministratore approva.'],
  ['I miei dati sono visibili?', 'Gli altri vedono il tuo nickname. Il profilo da giocatore e la foto sono pubblici solo se autorizzati e confermati da te, e puoi revocarli quando vuoi dal tuo account.'],
  ['Il Fantacalcio costa qualcosa?', 'No: usa crediti virtuali, non ci sono scommesse, pagamenti o premi in denaro.'],
  ['Il minuto della partita è preciso?', 'No, è indicativo: gli eventi sono inseriti dallo staff e possono essere corretti.'],
];

export function SpacePanel({ client, onClose, onTour }: { client: SupabaseClient; onClose: () => void; onTour: () => void }) {
  const [tab, setTab] = useState<Tab>('agenda');
  const [agenda, setAgenda] = useState<AgendaItem[] | null>(null);
  const [stats, setStats] = useState<MyStats | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let on = true;
    Promise.all([fetchAgenda(client), fetchMyStats(client)])
      .then(([a, s]) => { if (on) { setAgenda(a); setStats(s); } })
      .catch((e: unknown) => { if (on) setError(e instanceof Error ? e.message : 'Errore'); });
    return () => { on = false; };
  }, [client]);

  function download() {
    if (!agenda) return;
    const url = URL.createObjectURL(new Blob([toIcs(agenda)], { type: 'text/calendar' }));
    const a = document.createElement('a');
    a.href = url; a.download = 'cav-fc-calendario.ics'; a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="sc-wrap" aria-labelledby="sc-title">
      <div className="db-back"><button type="button" className="sp-close is-back" onClick={onClose}>Home</button></div>
      <h1 id="sc-title" className="db-title">Il mio spazio</h1>
      <div className="ml-tabs" role="group" aria-label="Sezioni del mio spazio">
        {([['agenda', 'Calendario'], ['stats', 'Statistiche'], ['help', 'Aiuto']] as Array<[Tab, string]>).map(([k, l]) => (
          <button key={k} type="button" className="ml-tab" aria-pressed={tab === k} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>
      {error && <p role="alert" className="ml-error">{error}</p>}

      {tab === 'agenda' && (
        <div className="sc-block">
          {!agenda && !error && <div className="ml-skeleton" aria-busy="true" />}
          {agenda?.length === 0 && <p className="ml-empty">Nessun impegno in programma.</p>}
          <ul className="sc-list">
            {agenda?.map((it, i) => (
              <li key={`${it.kind}-${i}`} className={`sc-item is-${it.kind}`}>
                <span className="sc-tag">{AGENDA_LABEL[it.kind] ?? it.kind}</span>
                <strong>{it.title}</strong>
                <small>{formatKickoff(it.at)}{it.detail ? ` · ${it.detail}` : ''}</small>
              </li>
            ))}
          </ul>
          {agenda && agenda.length > 0 && <button type="button" className="sp-close" onClick={download}>Scarica nel calendario (.ics)</button>}
        </div>
      )}

      {tab === 'stats' && stats && (
        <div className="sc-block">
          <ul className="sc-kpis">
            <li><b>{stats.points}</b><span>punti</span></li>
            <li><b>{stats.attendance}</b><span>presenze</span></li>
            <li><b>{stats.predictions_correct}/{stats.predictions_settled}</b><span>pronostici esatti</span></li>
            <li><b>{stats.mvp_votes}</b><span>voti MVP</span></li>
          </ul>
          <h2 className="md-sub">Riconoscimenti</h2>
          <ul className="sc-badges">
            {badges(stats).map((b) => (
              <li key={b.key} className={b.earned ? 'is-on' : undefined}>
                <strong>{b.label}</strong><small>{b.earned ? 'Ottenuto' : b.hint}</small>
              </li>
            ))}
          </ul>
          {stats.mvp_awards.length > 0 && (
            <>
              <h2 className="md-sub">Migliori in campo (votazioni chiuse)</h2>
              <ul className="sc-list">{stats.mvp_awards.map((a) => <li key={a.match_id} className="sc-item"><strong>{a.player ?? 'Giocatore non pubblico'}</strong><small>{a.label} · {a.votes} voti</small></li>)}</ul>
            </>
          )}
          {stats.history.length > 0 && (
            <>
              <h2 className="md-sub">Ultimi punti</h2>
              <ul className="sc-list">{stats.history.slice(0, 10).map((h, i) => <li key={i} className="sc-item"><strong>{h.amount > 0 ? '+' : ''}{h.amount}</strong><small>{h.reason}</small></li>)}</ul>
            </>
          )}
        </div>
      )}

      {tab === 'help' && (
        <div className="sc-block">
          <button type="button" className="sp-submit" onClick={onTour}>RIAPRI LA GUIDA INIZIALE</button>
          <h2 className="md-sub">{FANTASY.title}</h2>
          <p>{FANTASY.text}</p>
          <ul>{FANTASY.points?.map((p) => <li key={p}>{p}</li>)}</ul>
          <h2 className="md-sub">{FANCAM.title}</h2>
          <p>{FANCAM.text}</p>
          <ul>{FANCAM.points?.map((p) => <li key={p}>{p}</li>)}</ul>
          <h2 className="md-sub">Domande frequenti</h2>
          {FAQ.map(([q, a]) => <details key={q} className="sc-faq"><summary>{q}</summary><p>{a}</p></details>)}
        </div>
      )}
    </section>
  );
}
