// Regole pure dei sondaggi: stessi limiti di community.create_poll (migrazione 0022).
export const MIN_OPTIONS = 2;
export const MAX_OPTIONS = 8;

export function cleanOptions(options: string[]): string[] {
  return options.map((o) => o.trim()).filter((o) => o !== '');
}

export function pollDraftError(question: string, options: string[], closesAt: string, now = Date.now()): string | null {
  const q = question.trim();
  const opts = cleanOptions(options);
  if (q.length < 5 || q.length > 200) return 'La domanda deve avere tra 5 e 200 caratteri.';
  if (opts.length < MIN_OPTIONS || opts.length > MAX_OPTIONS) return 'Servono da 2 a 8 opzioni.';
  if (opts.some((o) => o.length > 80)) return 'Ogni opzione può avere al massimo 80 caratteri.';
  if (new Set(opts.map((o) => o.toLowerCase())).size !== opts.length) return 'Le opzioni devono essere diverse tra loro.';
  const end = Date.parse(closesAt);
  if (Number.isNaN(end) || end <= now) return 'La chiusura deve essere nel futuro.';
  return null;
}

export function percent(votes: number, total: number): number {
  return total > 0 ? Math.round((votes / total) * 100) : 0;
}
