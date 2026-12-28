const kickoffFormat = new Intl.DateTimeFormat('it-IT', {
  weekday: 'short',
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Rome',
});

export function formatKickoff(iso: string): string {
  return kickoffFormat.format(new Date(iso));
}
