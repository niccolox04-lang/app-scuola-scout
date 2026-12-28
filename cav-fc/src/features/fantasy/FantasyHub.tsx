import { useCallback, useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchFantasy, fetchStandings, moderateTeam, setFantasyOptIn, type FantasyState, type Standings } from '../../services/fantasyService';
import { formatKickoff } from '../../lib/format';
import { TeamBuilder } from './TeamBuilder';
import { FantasyAdmin } from './FantasyAdmin';
import { FantasyRules } from './FantasyRules';
import { FantasyInsights } from './FantasyInsights';
import { FantasyLeagues } from './FantasyLeagues';
import { RULE_LABEL } from './squad';
import { roundReport } from './report';
import './fantasy.css';

type Tab = 'team' | 'round' | 'leagues' | 'standings' | 'rules' | 'manage';

export function FantasyHub({ client }: { client: SupabaseClient }) {
  const [state, setState] = useState<FantasyState | null>(null);
  const [standings, setStandings] = useState<Standings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('team');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [s, t] = await Promise.all([fetchFantasy(client), fetchStandings(client)]);
      setState(s);
      setStandings(t);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Errore');
    }
  }, [client]);

  useEffect(() => { void load(); }, [load]);

  async function act(action: () => Promise<unknown>) {
    setBusy(true);
    try {
      await action();
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Operazione non riuscita');
    } finally {
      setBusy(false);
    }
  }

  const tabs: Array<[Tab, string]> = [['team', 'La mia squadra'], ['round', 'Giornata'], ['leagues', 'Leghe'], ['standings', 'Classifiche'], ['rules', 'Regole']];
  if (state?.can_manage) tabs.push(['manage', 'Gestione']);
  const season = state?.season ?? null;

  return (
    <section className="fx-wrap" aria-labelledby="fx-title">
      <header className="fx-hero">
        <p className="fx-kicker">Gioco gratuito · crediti virtuali</p>
        <h1 id="fx-title" className="fx-title">Fanta<em>-Cav</em></h1>
        <p className="fx-lead">{season ? `${season.name} · calcio a ${season.format} · budget ${season.budget} crediti` : 'La tua squadra con i giocatori veri del Cavour.'}</p>
        {season && state?.deadline && <p className="fx-chip">Formazione valida se salvata entro {formatKickoff(state.deadline)}</p>}
        {season && state?.window && (
          <p className="fx-chip fx-chip--market">
            {state.window.open
              ? `Mercato aperto fino a ${formatKickoff(state.window.closes_at)} · cambi usati ${state.window.used}/${season.transfers_per_window}`
              : `Il mercato apre ${formatKickoff(state.window.opens_at)}`}
          </p>
        )}
      </header>

      {error && <p role="alert" className="ml-error">{error}</p>}
      {!state && !error && <div className="ml-skeleton" aria-busy="true" aria-label="Caricamento Fantacalcio" />}
      {state && (
        <>
          {state.player && (
            <section className="fx-card fx-consent" aria-labelledby="fx-consent">
              <h2 id="fx-consent" className="md-sub">Sei un calciatore della rosa</h2>
              <p>{state.player.opted_in
                ? 'Partecipi al Fantacalcio: gli altri possono sceglierti e vedere i tuoi punteggi.'
                : 'Compari nel gioco solo se lo decidi tu. Gli altri vedrebbero nome sportivo, ruolo e punteggi calcolati dalle partite, anche quelli negativi. Puoi ritirarti quando vuoi.'}</p>
              <button type="button" disabled={busy} className={state.player.opted_in ? 'sp-close is-danger' : 'sp-close is-success'}
                onClick={() => act(() => setFantasyOptIn(client, !state.player!.opted_in))}>
                {state.player.opted_in ? 'Esci dal Fantacalcio' : 'Acconsento a partecipare'}
              </button>
            </section>
          )}

          <div className="ml-tabs" role="group" aria-label="Sezioni del Fantacalcio">
            {tabs.map(([key, label]) => (
              <button key={key} type="button" className="ml-tab" aria-pressed={tab === key} onClick={() => setTab(key)}>{label}</button>
            ))}
          </div>

          {tab === 'team' && (season
            ? <TeamBuilder client={client} state={state} onSaved={load} />
            : <p className="ml-empty">Il Fantacalcio non è ancora aperto. Lo avvia lo staff; intanto leggi le regole.</p>)}
          {tab === 'team' && standings && standings.history.length > 0 && (
            <section className="fx-history" aria-labelledby="fx-history">
              <h2 id="fx-history" className="db-section-title">I tuoi punteggi</h2>
              {(() => {
                const rep = roundReport(standings.history, 0, season?.captain_multiplier ?? 2);
                if (!rep) return null;
                return (
                  <section className="fx-card fx-report" aria-label="Pagella dell’ultima giornata">
                    <p className="fx-kicker">Pagella · {standings.history[0].label}</p>
                    <ul className="fx-report-grid">
                      {rep.best && <li><small>Il migliore</small><strong>{rep.best.name}</strong><b>{rep.best.points}</b></li>}
                      {rep.worst && <li><small>Da dimenticare</small><strong>{rep.worst.name}</strong><b>{rep.worst.points}</b></li>}
                      {rep.captain && <li><small>Capitano {rep.captain.name}</small><strong>bonus capitano</strong><b>+{rep.captain.extra}</b></li>}
                      {rep.trendVsPrev !== null && <li><small>Rispetto alla precedente</small><strong>{rep.trendVsPrev >= 0 ? 'in crescita' : 'in calo'}</strong><b>{rep.trendVsPrev > 0 ? '+' : ''}{rep.trendVsPrev}</b></li>}
                    </ul>
                    {rep.substitutions > 0 && <p className="fx-note">{rep.substitutions} sostituzion{rep.substitutions === 1 ? 'e' : 'i'} automatic{rep.substitutions === 1 ? 'a' : 'he'} dalla panchina.</p>}
                  </section>
                );
              })()}
              {standings.history.map((h) => (
                <details key={h.match_id} className="fx-card">
                  <summary><span>{h.label}</span><strong className="fx-pts">{Number(h.points)}</strong></summary>
                  {h.review && <p className="fx-note">I dati della partita sono stati corretti: il punteggio sarà ricalcolato dallo staff.</p>}
                  <ul className="fx-lines">
                    {h.players.map((p, i) => (
                      <li key={i}>
                        <span><strong>{p.name}</strong>{p.leader ? ' (C)' : ''} · {p.points}</span>
                        {p.breakdown && p.breakdown.length > 0 && (
                          <small>{p.breakdown.map((b) => `${RULE_LABEL[b.code] ?? b.code}${b.count > 1 ? ` ×${b.count}` : ''} ${b.points > 0 ? '+' : ''}${b.points}`).join(' · ')}</small>
                        )}
                      </li>
                    ))}
                  </ul>
                  {h.substitutions.map((s, i) => <p key={i} className="fx-note">Sostituzione automatica: {s.in} al posto di {s.out}.</p>)}
                </details>
              ))}
            </section>
          )}
          {tab === 'standings' && standings && (
            <>
              <h2 className="db-section-title">Squadre</h2>
              {standings.teams.length === 0 && <p className="ml-empty">Nessuna squadra iscritta.</p>}
              <ol className="fx-table">
                {standings.teams.map((t) => (
                  <li key={t.team_id} className={t.mine ? 'is-mine' : undefined}>
                    <span className="fx-pos">{t.rank}</span>
                    <span className="fx-who"><strong>{t.name}</strong><small>{t.nickname}{t.hidden ? ' · nascosta agli altri' : ''}</small></span>
                    <span className="fx-pts">{Number(t.points)}</span>
                    {state.can_manage && !t.mine && (
                      <button type="button" disabled={busy} className={t.hidden ? 'sp-close is-success' : 'sp-close is-danger'}
                        onClick={() => act(() => moderateTeam(client, t.team_id, !t.hidden))}>{t.hidden ? 'Mostra' : 'Nascondi nome'}</button>
                    )}
                  </li>
                ))}
              </ol>
              <h2 className="db-section-title">Calciatori</h2>
              {standings.players.length === 0 && <p className="ml-empty">I punti compaiono dopo la prima partita convalidata.</p>}
              <ol className="fx-table">
                {standings.players.map((p, i) => (
                  <li key={p.player_id}>
                    <span className="fx-pos">{i + 1}</span>
                    <span className="fx-who"><strong>{p.name}</strong><small>{p.appearances} presenze valutate</small></span>
                    <span className="fx-pts">{p.points}</span>
                  </li>
                ))}
              </ol>
            </>
          )}
          {tab === 'round' && <FantasyInsights client={client} />}
          {tab === 'leagues' && (season ? <FantasyLeagues client={client} /> : <p className="ml-empty">Le leghe si aprono con la stagione.</p>)}
          {tab === 'rules' && <FantasyRules state={state} />}
          {tab === 'manage' && state.can_manage && <FantasyAdmin client={client} state={state} onChanged={load} />}
        </>
      )}
    </section>
  );
}
