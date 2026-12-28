// Stockfish nel browser. Una richiesta alla volta; quella nuova può scavalcare quella in corso.
export interface Line { uci: string[]; cp: number; mate: number | null }   // cp: centesimi di pedone per chi muove
let w: Worker | null = null;
let ready: Promise<boolean> | null = null;
let onLine: ((l: string) => void) | null = null;
let chain: Promise<unknown> = Promise.resolve();

function boot(): Promise<boolean> {
  return (ready ??= new Promise((ok) => {
    try {
      w = new Worker('/stockfish/stockfish.js');
      const t = setTimeout(() => { fail(); ok(false); }, 40_000);
      w.onmessage = (e) => { const l = String(e.data); if (l === 'uciok') { clearTimeout(t); ok(true); } onLine?.(l); };
      w.onerror = () => { clearTimeout(t); fail(); ok(false); };
      w.postMessage('uci');
    } catch { ok(false); }
  }));
}
function fail() { w?.terminate(); w = null; ready = null; onLine = null; }
export const preload = () => { void boot(); };

export interface Ask { lines?: number; depth?: number; ms?: number; skill?: number }
/** Le mosse migliori nella posizione, dalla più forte. Lista vuota se il motore non parte. */
export function analyse(fen: string, { lines = 1, depth = 14, ms = 900, skill = 20 }: Ask = {}): Promise<Line[]> {
  const run = async (): Promise<Line[]> => {
    if (!(await boot()) || !w) return [];
    return new Promise((ok) => {
      const out: Line[] = [];
      const guard = setTimeout(() => { fail(); ok(out.filter(Boolean)); }, ms + 9000);
      onLine = (l) => {
        const m = l.match(/ multipv (\d+) score (cp|mate) (-?\d+).* pv (.+)/);
        if (m && !/bound/.test(l)) { const v = Number(m[3]); out[Number(m[1]) - 1] = { uci: m[4].trim().split(' '), cp: m[2] === 'cp' ? v : v > 0 ? 20000 - v * 10 : -20000 - v * 10, mate: m[2] === 'mate' ? v : null }; }
        if (l.startsWith('bestmove')) { clearTimeout(guard); onLine = null; ok(out.filter(Boolean)); }
      };
      w!.postMessage(`setoption name MultiPV value ${lines}`);
      w!.postMessage(`setoption name Skill Level value ${skill}`);
      w!.postMessage(`position fen ${fen}`);
      w!.postMessage(`go depth ${depth} movetime ${ms}`);
    });
  };
  const p = chain.then(run, run);
  chain = p;
  return p;
}
/** Probabilità di vittoria 0-100 a partire dai centesimi di pedone. */
export const winPct = (cp: number) => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * Math.max(-1500, Math.min(1500, cp)))) - 1);
export const mostraValutazione = (cp: number) => Math.abs(cp) > 15000 ? `M${Math.max(1, Math.ceil((20000 - Math.abs(cp)) / 10))}` : `${cp > 0 ? '+' : cp < 0 ? '−' : ''}${(Math.abs(cp) / 100).toFixed(1).replace('.', ',')}`;
