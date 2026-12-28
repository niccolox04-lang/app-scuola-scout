export interface Command { id: string; label: string; hint?: string; group: string; keywords?: string; run: () => void }

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

// Ricerca per parole: ogni parola digitata deve comparire in etichetta, gruppo o parole chiave.
export function filterCommands(list: Command[], query: string): Command[] {
  const words = norm(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return list;
  const scored = list.flatMap((c) => {
    const label = norm(c.label);
    const hay = `${label} ${norm(c.group)} ${norm(c.keywords ?? '')}`;
    if (!words.every((w) => hay.includes(w))) return [];
    return [{ c, score: words.reduce((s, w) => s + (label.startsWith(w) ? 0 : label.includes(w) ? 1 : 2), 0) }];
  });
  return scored.sort((a, b) => a.score - b.score).map((x) => x.c);
}
