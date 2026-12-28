// Movimento dei pezzi su una scacchiera vuota o con ostacoli: serve agli esercizi con un pezzo solo.
const F = 'abcdefgh';
export const CASE = Array.from({ length: 64 }, (_, i) => F[i % 8] + (Math.floor(i / 8) + 1));
const DIR: Record<string, [number, number][]> = {
  r: [[1, 0], [-1, 0], [0, 1], [0, -1]], b: [[1, 1], [1, -1], [-1, 1], [-1, -1]],
  n: [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]],
};
DIR.q = DIR.k = [...DIR.r, ...DIR.b];
export function mosse(p: string, from: string, muri: string[] = []): string[] {
  const out: string[] = []; const x0 = F.indexOf(from[0]), y0 = +from[1];
  for (const [dx, dy] of DIR[p]) for (let i = 1; i < 9; i++) {
    const x = x0 + dx * i, y = y0 + dy * i;
    if (x < 0 || x > 7 || y < 1 || y > 8 || muri.includes(F[x] + y)) break;
    out.push(F[x] + y);
    if (p === 'n' || p === 'k') break;
  }
  return out;
}
/** Numero minimo di mosse per raccogliere tutte le stelle, o null se non si può. */
export function minimo(p: string, from: string, stelle: string[], muri: string[] = []): number | null {
  const full = (1 << stelle.length) - 1; const seen = new Set([`${from}0`]); let q: [string, number][] = [[from, 0]];
  for (let d = 0; q.length && d < 40; d++) {
    const n: [string, number][] = [];
    for (const [s, m] of q) { if (m === full) return d; for (const t of mosse(p, s, muri)) { const i = stelle.indexOf(t); const mm = i >= 0 ? m | (1 << i) : m; const k = t + mm; if (!seen.has(k)) { seen.add(k); n.push([t, mm]); } } }
    q = n;
  }
  return null;
}
export const fenPezzo = (p: string, sq: string): string => {
  const rows = Array.from({ length: 8 }, () => Array<string>(8).fill('')); rows[8 - +sq[1]][F.indexOf(sq[0])] = p.toUpperCase();
  return `${rows.map((r) => { let s = '', n = 0; for (const c of r) if (c) { s += (n || '') + c; n = 0; } else n++; return s + (n || ''); }).join('/')} w - - 0 1`;
};
export const scura = (s: string) => (F.indexOf(s[0]) + +s[1]) % 2 === 1;
