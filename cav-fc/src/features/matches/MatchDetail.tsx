import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchMatchDetail, fetchMvpResults, fetchMyMvp, castMvp, fetchLineup,
  type MvpResult } from '../../services/matchService';
import { fetchMatchCenter, reactToEvent, approxMinute, REACTIONS, STAT_LABEL, type MatchCenter, type ReactionCode } from '../../services/liveService';
import type { Player } from '../../services/teamService';
import { type UpcomingMatch } from '../../services/footballService';
import { formatKickoff } from '../../lib/format';
import { STATUS_LABEL } from '../football/matchStatus';
import { EVENT_ICON, labelForEvent, type EventKind } from '../football/eventKinds';
import { FanCamPanel } from '../fancam/FanCamPanel';
import './matches.css';

const MVP_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const POLL_MS = 15_000;

interface Loaded {
  match: UpcomingMatch;
  center: MatchCenter;
  mvp: MvpResult[];
  myVote: string | null;
  lineup: Player[];
}
type Tab = 'chronicle' | 'pitch' | 'stats' | 'callups' | 'cam';
const TABS: Array<[Tab, string]> = [['chronicle', 'Cronaca'], ['pitch', 'Campo'], ['stats', 'Statistiche'], ['callups', 'Convocati'], ['cam', 'Fan-Cam']];

export function MatchDetail({ client, matchId, onBack, onGoto }: {
  client: SupabaseClient; matchId: string; onBack: () => void; onGoto?: (target: 'home' | 'fantasy') => void;
}) {
  const [data, setData] = useState<Loaded | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [voteId, setVoteId] = useState('');
  const [voteBusy, setVoteBusy] = useState(false);
  const [voteMsg, setVoteMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [reload, setReload] = useState(0);
  const [tab, setTab] = useState<Tab>('chronicle');
  const [tick, setTick] = useState(0);

  const load = useCallback(async (): Promise<UpcomingMatch | null> => {
    const match = await fetchMatchDetail(client, matchId);
    if (!match) return null;
    const [center, mvp, myVote, lineup] = await Promise.all([
      fetchMatchCenter(client, matchId), fetchMvpResults(client, matchId), fetchMyMvp(client, matchId), fetchLineup(client, matchId),
    ]);
    setData({ match, center, mvp, myVote, lineup });
    return match;
  }, [client, matchId]);

  useEffect(() => {
    let active = true;
    setError(null);
    load().then((m) => { if (active && !m) setNotFound(true); })
      .catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : 'Errore sconosciuto'); });
    return () => { active = false; };
  }, [load, reload]);

  // Aggiornamento ogni 15 secondi solo mentre la partita è in corso; il minuto avanza ogni 30 s.
  const status = data?.center.status;
  useEffect(() => {
    if (status !== 'live' && status !== 'half_time') return;
    const poll = setInterval(() => { void load().catch(() => undefined); }, POLL_MS);
    const clock = setInterval(() => setTick((n) => n + 1), 30_000);
    return () => { clearInterval(poll); clearInterval(clock); };
  }, [status, load]);

  if (notFound) {
    return (
      <section className="md-wrap">
        <p className="ml-empty">Partita non trovata.</p>
        <button type="button" className="md-back is-back" onClick={onBack}>Torna alle partite</button>
      </section>
    );
  }
  if (error) {
    return (
      <section className="md-wrap">
        <p role="alert" className="ml-error">Impossibile caricare la partita: {error}</p>
        <button type="button" className="md-back" onClick={() => setReload((n) => n + 1)}>Riprova</button>
      </section>
    );
  }
  if (!data) {
    return <div className="ml-skeleton" aria-busy="true" aria-label="Caricamento partita" />;
  }

  const { match, center, mvp, myVote, lineup } = data;
  const hasScore = match.homeScore !== null && match.awayScore !== null;
  const finished = match.status === 'finished';
  const live = center.status === 'live' || center.status === 'half_time';
  const minute = approxMinute(center, Date.now(), Date.parse(center.server_now) + tick * 0);
  const votingOpen = finished && Date.now() < Date.parse(match.kickoffAt) + MVP_WINDOW_MS;
  const canVote = votingOpen && myVote === null && lineup.length > 0;
  const starters = center.squad.filter((p) => p.starter);
  const bench = center.squad.filter((p) => !p.starter);

  async function vote(e: FormEvent) {
    e.preventDefault();
    if (!voteId || voteBusy) return;
    setVoteBusy(true);
    setVoteMsg(null);
    try {
      await castMvp(client, matchId, voteId);
      setVoteMsg({ ok: true, text: 'Voto registrato. Grazie!' });
      setReload((n) => n + 1);
    } catch (err) {
      setVoteMsg({ ok: false, text: err instanceof Error ? err.message : 'Voto non riuscito' });
    } finally {
      setVoteBusy(false);
    }
  }

  async function react(eventId: string, current: ReactionCode | null, code: ReactionCode) {
    try {
      await reactToEvent(client, eventId, current === code ? null : code);
      await load();
    } catch { /* la reazione è un extra: un errore non deve disturbare */ }
  }

  return (
    <section className="md-wrap" aria-labelledby="md-title">
      <button type="button" className="md-back is-back" onClick={onBack}>Partite</button>

      <header className={`md-head${live ? ' is-live' : ''}`}>
        <p className="md-meta">
          {live && <span className="md-live">● {center.status === 'half_time' ? 'INTERVALLO' : `IN CORSO${minute ? ` · ${minute}’` : ''}`}</span>}
          {!live && <span>{STATUS_LABEL[match.status]}</span>} · {match.competition}{match.isDerby ? ' · DERBY' : ''}
        </p>
        <h1 id="md-title" className="md-title">
          {match.homeName} <span className="md-vs">{hasScore ? `${match.homeScore} – ${match.awayScore}` : 'vs'}</span> {match.awayName}
        </h1>
        <p className="md-meta">{formatKickoff(match.kickoffAt)}{match.venue ? ` · ${match.venue}` : ''}</p>
        {live && <p className="md-hint">Il minuto è indicativo e i dati sono inseriti dallo staff: si aggiornano ogni 15 secondi.</p>}
        <div className="md-links">
          {!finished && <button type="button" className="sp-close" onClick={() => onGoto?.('home')}>Pronostici</button>}
          <button type="button" className="sp-close" onClick={() => onGoto?.('fantasy')}>Fantacalcio</button>
        </div>
      </header>

      <div className="ml-tabs" role="group" aria-label="Sezioni della partita">
        {TABS.map(([key, label]) => (
          <button key={key} type="button" className="ml-tab" aria-pressed={tab === key} onClick={() => setTab(key)}>{label}</button>
        ))}
      </div>

      {tab === 'chronicle' && (
        <section className="md-block" aria-labelledby="md-timeline">
          <h2 id="md-timeline" className="md-sub">Cronaca</h2>
          {center.events.length === 0 && <p className="ml-empty">Nessun evento registrato.</p>}
          <ol className="md-timeline">
            {center.events.map((ev) => {
              const kind = ev.kind as EventKind;
              return (
                <li key={ev.id} className="md-event">
                  <span className="md-min">{ev.minute !== null ? `${ev.minute}’` : '—'}</span>
                  <span className="md-evt">
                    <strong>{EVENT_ICON[kind] ?? ''} {labelForEvent(ev.kind)}{ev.player ? ` · ${ev.player}` : ''}</strong>
                    {ev.related && <small>{ev.kind === 'substitution' ? `Entra ${ev.related}` : `Assist ${ev.related}`}</small>}
                    <span className="md-reacts">
                      {REACTIONS.map((r) => (
                        <button key={r.code} type="button" className="md-react" aria-pressed={ev.mine === r.code} aria-label={`${r.label}${ev.reactions[r.code] ? `, ${ev.reactions[r.code]}` : ''}`}
                          onClick={() => void react(ev.id, ev.mine, r.code)}>
                          <span aria-hidden="true">{r.icon}</span>{ev.reactions[r.code] ? <b>{ev.reactions[r.code]}</b> : null}
                        </button>
                      ))}
                    </span>
                  </span>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      {tab === 'pitch' && (
        <section className="md-block" aria-labelledby="md-pitch">
          <h2 id="md-pitch" className="md-sub">Formazioni</h2>
          {center.squad.length === 0 && <p className="ml-empty">La formazione non è ancora stata registrata.</p>}
          {starters.length > 0 && (
            <>
              <h3 className="md-label">Titolari</h3>
              <ul className="md-squad">{starters.map((p) => (
                <li key={p.player_id} className={p.on_field ? undefined : 'is-off'}><b>{p.number ?? '·'}</b>{p.name}{!p.on_field && <small>fuori</small>}</li>
              ))}</ul>
            </>
          )}
          {bench.length > 0 && (
            <>
              <h3 className="md-label">Panchina</h3>
              <ul className="md-squad">{bench.map((p) => (
                <li key={p.player_id} className={p.on_field ? undefined : 'is-off'}><b>{p.number ?? '·'}</b>{p.name}{p.on_field && <small>in campo</small>}</li>
              ))}</ul>
            </>
          )}
        </section>
      )}

      {tab === 'stats' && (
        <section className="md-block" aria-labelledby="md-stats">
          <h2 id="md-stats" className="md-sub">Statistiche</h2>
          {center.stats.length === 0 && <p className="ml-empty">Lo staff non ha inserito statistiche per questa partita: non ne mostriamo di stimate.</p>}
          {center.stats.map((s) => {
            const total = s.cavour + s.opponent || 1;
            return (
              <div key={s.key} className="md-stat">
                <div className="md-stat-row"><b>{s.cavour}</b><span>{STAT_LABEL[s.key] ?? s.key}</span><b>{s.opponent}</b></div>
                <progress max={total} value={s.cavour} aria-label={STAT_LABEL[s.key] ?? s.key} />
              </div>
            );
          })}
          <p className="md-hint">Prima il Cavour, poi gli avversari.</p>
        </section>
      )}

      {tab === 'callups' && (
        <section className="md-block" aria-labelledby="md-callups">
          <h2 id="md-callups" className="md-sub">Convocati e indisponibili</h2>
          {center.callups.length === 0 && <p className="ml-empty">Nessuna convocazione pubblica. Compaiono solo i giocatori con profilo pubblicato.</p>}
          <ul className="md-squad">{center.callups.map((p, i) => (
            <li key={i} className={p.available ? undefined : 'is-off'}><b>{p.number ?? '·'}</b>{p.name}<small>{p.available ? 'convocato' : 'indisponibile'}</small></li>
          ))}</ul>
        </section>
      )}

      {tab === 'cam' && <FanCamPanel client={client} matchId={matchId} />}

      {finished && (
        <section className="md-block" aria-labelledby="md-mvp">
          <h2 id="md-mvp" className="md-sub">MVP</h2>

          {mvp.length > 0 && (
            <ol className="md-mvp-list">
              {mvp.slice(0, 3).map((r) => (
                <li key={r.playerId}><span>{r.playerName}</span><span>{r.votes} voti</span></li>
              ))}
            </ol>
          )}

          {myVote && <p className="ml-empty">Hai già votato per questa partita.</p>}

          {canVote && (
            <form className="md-vote" onSubmit={vote}>
              <label className="md-label" htmlFor="mvp-select">Chi è stato il migliore in campo?</label>
              <select id="mvp-select" className="md-input" value={voteId} onChange={(e) => setVoteId(e.target.value)}>
                <option value="">Scegli il giocatore</option>
                {lineup.map((p) => <option key={p.id} value={p.id}>{p.number ? `${p.number} · ` : ''}{p.name}</option>)}
              </select>
              <button type="submit" className="md-submit" disabled={!voteId || voteBusy}>
                {voteBusy ? 'INVIO…' : 'VOTA'}
              </button>
              <p className="md-hint">Un voto per utente, solo per chi è sceso in campo. Puoi votare entro sette giorni dal calcio d’inizio.</p>
            </form>
          )}

          {!votingOpen && mvp.length === 0 && <p className="ml-empty">Votazione chiusa.</p>}
          {votingOpen && lineup.length === 0 && (
            <p className="ml-empty">Formazione non ancora registrata: la votazione sarà disponibile dopo la pubblicazione.</p>
          )}
          {voteMsg && <p role={voteMsg.ok ? 'status' : 'alert'} className={voteMsg.ok ? 'md-ok' : 'ml-error'}>{voteMsg.text}</p>}
        </section>
      )}
    </section>
  );
}
