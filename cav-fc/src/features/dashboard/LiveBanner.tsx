import type { UpcomingMatch } from '../../services/footballService';

// Striscia in cima alla Home quando una partita è in corso: un tocco e si è nel centro partita.
export function LiveBanner({ match, onOpen }: { match: UpcomingMatch; onOpen: () => void }) {
  const half = match.status === 'half_time';
  const score = match.homeScore !== null && match.awayScore !== null ? `${match.homeScore} – ${match.awayScore}` : 'vs';
  return (
    <button type="button" className="lb-banner" onClick={onOpen}>
      <span className="lb-dot" aria-hidden="true" />
      <span className="lb-text">
        <strong>{half ? 'INTERVALLO' : 'IN DIRETTA'}</strong>
        <span>{match.homeName} {score} {match.awayName}</span>
      </span>
      <span className="lb-go">Segui →</span>
    </button>
  );
}
