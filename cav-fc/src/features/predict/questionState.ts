// Una domanda accetta pronostici solo se è aperta e non è ancora scaduta.
// Il controllo definitivo è nel trigger del database (game.enforce_prediction_window).
export function isQuestionOpen(status: string, closesAt: string, now: number): boolean {
  return status === 'open' && now < Date.parse(closesAt);
}
