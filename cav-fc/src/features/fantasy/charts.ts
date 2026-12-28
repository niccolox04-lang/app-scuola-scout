// Calcoli dei grafici, separati dall'interfaccia per poterli provare.
export function sparkPath(values: number[], w = 300, h = 90, pad = 8): string {
  if (values.length === 0) return '';
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const step = values.length > 1 ? (w - pad * 2) / (values.length - 1) : 0;
  return values
    .map((v, i) => `${i === 0 ? 'M' : 'L'}${(pad + i * step).toFixed(1)} ${(h - pad - ((v - min) / span) * (h - pad * 2)).toFixed(1)}`)
    .join(' ');
}

export function barWidths(values: number[]): number[] {
  const max = Math.max(...values, 0);
  return values.map((v) => (max > 0 ? Math.max(4, Math.round((Math.max(v, 0) / max) * 100)) : 4));
}

export const MEDALS = ['🥇', '🥈', '🥉'];
