import type { UpcomingMatch } from '../../services/footballService';
import { formatKickoff } from '../../lib/format';
import { STATUS_LABEL } from './matchStatus';
import { countdownLabel } from './countdown';
import './nextMatch.css';

// Elemento centrale della dashboard: la partita successiva, con stato e accesso al dettaglio.
export function NextMatchHero({ match, onOpen }: { match: UpcomingMatch; onOpen: () => void }) {
  const hasScore = match.homeScore !== null && match.awayScore !== null;
  return (
    <section className="nmh" aria-labelledby="nmh-title">
      <p className="nmh-kicker">PROSSIMA PARTITA{match.isDerby ? ' · DERBY' : ''}</p>
      <h2 id="nmh-title" className="nmh-comp">{match.competition}</h2>
      <div className="nmh-teams">
        <span className={match.isCavourHome ? 'nmh-team nmh-team--cavour' : 'nmh-team'}>{match.homeName}</span>
        <span className="nmh-vs" aria-label={hasScore ? `${match.homeScore} a ${match.awayScore}` : 'contro'}>
          {hasScore ? `${match.homeScore} – ${match.awayScore}` : 'VS'}
        </span>
        <span className={!match.isCavourHome ? 'nmh-team nmh-team--cavour' : 'nmh-team'}>{match.awayName}</span>
      </div>
      <p className="nmh-meta">
        {formatKickoff(match.kickoffAt)}{match.venue ? ` · ${match.venue}` : ''}
      </p>
      {!hasScore && countdownLabel(match.kickoffAt) && <p className="nmh-countdown">{countdownLabel(match.kickoffAt)}</p>}
      <div className="nmh-actions">
        <span className="nmh-status">{STATUS_LABEL[match.status]}</span>
        <button type="button" className="nmh-btn" onClick={onOpen}>DETTAGLIO PARTITA</button>
      </div>
    </section>
  );
}
