// "Tra 2 giorni", "Tra 5 ore": null quando il calcio d'inizio è passato.
export function countdownLabel(kickoffIso: string, now = Date.now()): string | null {
  const minutes = Math.floor((Date.parse(kickoffIso) - now) / 60_000);
  if (!Number.isFinite(minutes) || minutes <= 0) return null;
  if (minutes < 60) return `Tra ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours === 1 ? 'Tra 1 ora' : `Tra ${hours} ore`;
  const days = Math.floor(hours / 24);
  return days === 1 ? 'Tra 1 giorno' : `Tra ${days} giorni`;
}
