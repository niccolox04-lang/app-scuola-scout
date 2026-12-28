import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchInsights, type Insights } from '../../services/fantasyService';
import { ROLE_LABEL } from './squad';
import { barWidths, MEDALS, sparkPath } from './charts';

export function FantasyInsights({ client }: { client: SupabaseClient }) {
  const [data, setData] = useState<Insights | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let on = true;
    fetchInsights(client).then((d) => { if (on) setData(d); }).catch((e: unknown) => { if (on) setError(e instanceof Error ? e.message : 'Errore'); });
    return () => { on = false; };
  }, [client]);

  if (error) return <p role="alert" className="ml-error">{error}</p>;
  if (!data) return <div className="ml-skeleton" aria-busy="true" aria-label="Caricamento" />;
  if (!data.round && data.classes.length === 0 && data.trend.length === 0) {
    return <p className="ml-empty">Le statistiche compaiono dopo la prima partita convalidata dallo staff.</p>;
  }
  const last = data.trend[data.trend.length - 1];
  const widths = barWidths(data.classes.map((c) => Number(c.avg_points)));

  return (
    <div className="fi-wrap">
      {data.round && (
        <section className="fx-card fi-round" aria-labelledby="fi-round">
          <p className="fx-kicker">Giornata</p>
          <h2 id="fi-round" className="md-sub">{data.round.label}</h2>
          <h3 className="fi-h">I migliori in campo</h3>
          <ol className="fi-podium">
            {data.round.top_players.map((p, i) => (
              <li key={i} className={`fi-pod fi-pod--${i}`}>
                <span className="fi-medal" aria-hidden="true">{MEDALS[i] ?? ''}</span>
                <span className="fi-name"><strong>{p.name}</strong><small>{ROLE_LABEL[p.role] ?? p.role}</small></span>
                <b className="fi-score">{p.points}</b>
              </li>
            ))}
          </ol>
          {data.round.top_teams.length > 0 && (
            <>
              <h3 className="fi-h">Le squadre migliori</h3>
              <ol className="fi-podium">
                {data.round.top_teams.map((t, i) => (
                  <li key={i} className={`fi-pod${t.mine ? ' is-mine' : ''}`}>
                    <span className="fi-medal" aria-hidden="true">{MEDALS[i] ?? ''}</span>
                    <span className="fi-name"><strong>{t.name}</strong><small>{t.nickname}</small></span>
                    <b className="fi-score">{Number(t.points)}</b>
                  </li>
                ))}
              </ol>
            </>
          )}
        </section>
      )}

      {data.trend.length > 0 && last && (
        <section className="fx-card" aria-labelledby="fi-trend">
          <h2 id="fi-trend" className="md-sub">Il tuo andamento</h2>
          <ul className="fi-kpis">
            <li><b>{Number(last.total)}</b><span>punti totali</span></li>
            <li><b>{last.rank}°</b><span>posizione</span></li>
            <li><b>{Math.max(...data.trend.map((t) => Number(t.points)))}</b><span>miglior giornata</span></li>
          </ul>
          <svg className="fi-spark" viewBox="0 0 300 90" role="img" aria-label={`Punti accumulati in ${data.trend.length} giornate, ora ${Number(last.total)}`}>
            <path d={sparkPath(data.trend.map((t) => Number(t.total)))} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </section>
      )}

      {data.classes.length > 0 && (
        <section className="fx-card" aria-labelledby="fi-class">
          <h2 id="fi-class" className="md-sub">Classe contro classe</h2>
          <p className="fx-note">Media dei punti delle squadre della classe. Compaiono solo le classi con almeno due squadre.</p>
          <ol className="fi-bars">
            {data.classes.map((c, i) => (
              <li key={c.label}>
                <span className="fi-cl"><b>{MEDALS[i] ?? `${i + 1}.`} {c.label}</b><small>{c.teams} squadre</small></span>
                <progress className="fi-bar" max={100} value={widths[i]} aria-label={`Media ${c.label}`} />
                <b className="fi-score">{Number(c.avg_points)}</b>
              </li>
            ))}
          </ol>
        </section>
      )}

      {data.records.length > 0 && (
        <section className="fx-card" aria-labelledby="fi-rec">
          <h2 id="fi-rec" className="md-sub">Record della stagione</h2>
          <ul className="fi-records">
            {data.records.map((r, i) => <li key={i}><strong>{r.points} punti</strong><span>{r.name} · {r.label}</span></li>)}
          </ul>
        </section>
      )}
    </div>
  );
}
