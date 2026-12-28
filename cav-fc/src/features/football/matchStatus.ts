// Stati delle partite (migrazione 0003). Le etichette sono in italiano.
export const MATCH_STATUSES = [
  'scheduled', 'predictions_open', 'live', 'half_time',
  'finished', 'postponed', 'cancelled',
] as const;

export type MatchStatus = (typeof MATCH_STATUSES)[number];

export const STATUS_LABEL: Record<MatchStatus, string> = {
  scheduled: 'Programmata',
  predictions_open: 'Pronostici aperti',
  live: 'In corso',
  half_time: 'Intervallo',
  finished: 'Terminata',
  postponed: 'Rinviata',
  cancelled: 'Annullata',
};

export function isMatchStatus(value: unknown): value is MatchStatus {
  return typeof value === 'string' && (MATCH_STATUSES as readonly string[]).includes(value);
}
