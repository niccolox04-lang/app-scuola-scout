export const EVENT_KINDS = ['goal', 'penalty_goal', 'penalty_missed', 'penalty_saved', 'own_goal', 'yellow', 'red', 'substitution'] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

export const EVENT_LABEL: Record<EventKind, string> = {
  goal: 'Gol',
  penalty_goal: 'Rigore segnato',
  penalty_missed: 'Rigore sbagliato',
  penalty_saved: 'Rigore parato',
  own_goal: 'Autogol',
  yellow: 'Ammonizione',
  red: 'Espulsione',
  substitution: 'Sostituzione',
};

export const EVENT_ICON: Record<EventKind, string> = {
  goal: '⚽', penalty_goal: '⚽', penalty_missed: '✖', penalty_saved: '🧤', own_goal: '⚽',
  yellow: '🟨', red: '🟥', substitution: '🔁',
};

export function labelForEvent(kind: string): string {
  return (EVENT_KINDS as readonly string[]).includes(kind)
    ? EVENT_LABEL[kind as EventKind]
    : kind;
}
