import type { UpcomingMatch } from '../../services/footballService';
import { formatKickoff } from '../../lib/format';
import { STATUS_LABEL } from './matchStatus';
import './match.css';

export function MatchCard({ match, onOpen }: { match: UpcomingMatch; onOpen?: () => void }) {
  const hasScore = match.homeScore !== null && match.awayScore !== null;
  const canPredict = match.status === 'scheduled' || match.status === 'predictions_open';

  return (
    <article className="mc-card" aria-labelledby={`mc-${match.id}`}>
      <header className="mc-head">
        <span className="mc-competition">{match.competition}</span>
        {match.isDerby && <span className="mc-badge">DERBY</span>}
      </header>

      <div className="mc-teams" id={`mc-${match.id}`}>
        <span className={match.isCavourHome ? 'mc-team mc-team--cavour' : 'mc-team'}>{match.homeName}</span>
        <span className="mc-score" aria-label={hasScore ? `${match.homeScore} a ${match.awayScore}` : 'contro'}>
          {hasScore ? `${match.homeScore} – ${match.awayScore}` : 'VS'}
        </span>
        <span className={!match.isCavourHome ? 'mc-team mc-team--cavour' : 'mc-team'}>{match.awayName}</span>
      </div>

      <footer className="mc-meta">
        <span>{formatKickoff(match.kickoffAt)}</span>
        {match.venue && <span>{match.venue}</span>}
        <span className="mc-status">{STATUS_LABEL[match.status]}</span>
      </footer>

      {canPredict && (
        <p className="mc-deadline">Pronostici fino alle {formatKickoff(match.predictionsCloseAt)}</p>
      )}

      {onOpen && (
        <button type="button" className="mc-open" onClick={onOpen}>
          Dettaglio partita
        </button>
      )}
    </article>
  );
}
