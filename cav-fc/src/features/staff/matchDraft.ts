export interface MatchDraft {
  opponent: string;
  competition: string;
  kickoff: string; // valore di <input type="datetime-local">
  venue: string;
}

// Controlli di cortesia: le regole vere sono in football.create_match.
export function matchDraftError(d: MatchDraft, now = Date.now()): string | null {
  const opponent = d.opponent.trim();
  const competition = d.competition.trim();
  if (opponent.length < 2 || opponent.length > 80) return 'Scrivi il nome dell’avversario (2–80 caratteri).';
  if (competition.length < 2 || competition.length > 80) return 'Indica la competizione (2–80 caratteri).';
  const when = Date.parse(d.kickoff);
  if (Number.isNaN(when)) return 'Scegli data e ora.';
  if (when <= now) return 'La data deve essere nel futuro.';
  if (d.venue.trim().length > 120) return 'Il nome del campo è troppo lungo.';
  return null;
}
