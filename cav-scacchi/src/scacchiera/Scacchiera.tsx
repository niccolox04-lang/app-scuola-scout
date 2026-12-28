import { Chess, type Move, type Square } from 'chess.js';
import { type CSSProperties, memo, useEffect, useMemo, useRef, useState } from 'react';
import type { Color, PieceType } from '../lib/tipi.ts';
import { PEZZO } from '../lib/formato.ts';
import { usePrefs } from '../lib/preferenze.ts';
import { PEZZI } from './pezzi.ts';

export type Mark = 'ok' | 'no' | 'meta' | 'stella' | 'muro' | 'scelta' | 'luce' | 'matto';
export interface Arrow { from: string; to: string; tone?: 'ok' | 'no' | 'idea' }
export interface BoardProps {
  fen: string; side?: Color; can?: Color | 'both' | null; onMove?: (m: { from: string; to: string; promotion?: string; san: string; uci: string }) => void;
  last?: string | null; arrows?: Arrow[]; marks?: Record<string, Mark>; onSquare?: (s: string) => void; blind?: boolean; coords?: boolean; label?: string;
  /** Mosse consentite quando non valgono le regole normali (esercizi con un pezzo solo). */
  dests?: Record<string, string[]>;
}

/** I colori pieni dei disegni diventano sfumature (definite una volta sola in Definizioni). */
const SFUMATI = Object.fromEntries(Object.entries(PEZZI).map(([k, v]) => [k, v.replaceAll('fill="#fffdf8"', 'fill="url(#pz-w) #fffdf8"').replaceAll('fill="#40378a"', 'fill="url(#pz-b) #40378a"')]));
export const Definizioni = () => (
  <svg className="definizioni" width="0" height="0" aria-hidden="true" focusable="false"><defs>
    <linearGradient id="pz-w" gradientUnits="userSpaceOnUse" x1="14" y1="6" x2="32" y2="41"><stop offset=".35" stopColor="#ffffff" /><stop offset="1" stopColor="#d9d0f2" /></linearGradient>
    <linearGradient id="pz-b" gradientUnits="userSpaceOnUse" x1="14" y1="6" x2="32" y2="41"><stop offset="0" stopColor="#6a5fc4" /><stop offset="1" stopColor="#2b2366" /></linearGradient>
    <radialGradient id="cm-t" cx=".38" cy=".3" r=".78"><stop offset=".25" stopColor="#fffaf0" /><stop offset="1" stopColor="#f0d3a4" /></radialGradient>
    <linearGradient id="cm-g" x1="0" x2="1"><stop offset=".2" stopColor="#fffaf0" /><stop offset="1" stopColor="#e8c796" /></linearGradient>
    <linearGradient id="cm-b" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#c46a37" /><stop offset="1" stopColor="#8a421f" /></linearGradient>
  </defs></svg>
);
export const Pezzo = memo(({ p, className = '' }: { p: string; className?: string }) => (
  <svg viewBox="0 0 45 45" className={`pz ${className}`} aria-hidden="true" dangerouslySetInnerHTML={{ __html: SFUMATI[p] }} />
));

const FILES = 'abcdefgh';
export const parseFen = (fen: string) => {
  const out: Record<string, string> = {};
  fen.split(' ')[0].split('/').forEach((row, r) => { let f = 0; for (const c of row) if (/\d/.test(c)) f += +c; else { out[FILES[f] + (8 - r)] = (c === c.toUpperCase() ? 'w' : 'b') + c.toUpperCase(); f++; } });
  return out;
};
const xy = (s: string, side: Color): [number, number] => { const f = FILES.indexOf(s[0]), r = +s[1] - 1; return side === 'w' ? [f, 7 - r] : [7 - f, r]; };
const place = ([x, y]: [number, number]): CSSProperties => ({ transform: `translate(${x * 100}%, ${y * 100}%)` });

interface Tok { id: number; sq: string; p: string }
let uid = 1;
/** Riconosce quali pezzi si sono spostati, così scivolano invece di sparire e riapparire. */
function track(prev: Tok[], next: Record<string, string>): Tok[] {
  const left = [...prev], out: Tok[] = [], missing: [string, string][] = [];
  for (const [sq, p] of Object.entries(next)) { const i = left.findIndex((t) => t.sq === sq && t.p === p); if (i >= 0) out.push(...left.splice(i, 1)); else missing.push([sq, p]); }
  for (const [sq, p] of missing) {
    let i = left.findIndex((t) => t.p === p);
    if (i < 0 && /[18]$/.test(sq)) i = left.findIndex((t) => t.p === `${p[0]}P` && Math.abs(+t.sq[1] - +sq[1]) === 1 && Math.abs(t.sq.charCodeAt(0) - sq.charCodeAt(0)) <= 1);
    if (i >= 0) { const [t] = left.splice(i, 1); out.push({ id: t.id, sq, p }); } else out.push({ id: uid++, sq, p });
  }
  return out.sort((a, b) => a.id - b.id);
}

export default function Scacchiera({ fen, side = 'w', can = null, onMove, last, arrows = [], marks = {}, onSquare, blind = false, coords, label = 'Scacchiera', dests }: BoardProps) {
  const prefs = usePrefs();
  const box = useRef<HTMLDivElement>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ sq: string; x: number; y: number; moved: boolean } | null>(null);
  const [promo, setPromo] = useState<{ from: string; to: string } | null>(null);
  const [focus, setFocus] = useState('e2');
  const pieces = useMemo(() => parseFen(fen), [fen]);
  const toks = useRef<Tok[]>([]);
  toks.current = useMemo(() => track(toks.current, pieces), [pieces]);

  const { moves, turn, check } = useMemo(() => {
    if (dests) return { moves: {} as Record<string, Move[]>, turn: null, check: null };
    try {
      const g = new Chess(fen, { skipValidation: true }); const by: Record<string, Move[]> = {};
      if (can) for (const m of g.moves({ verbose: true })) (by[m.from] ??= []).push(m);
      const k = g.isCheck() ? Object.entries(pieces).find(([, p]) => p === `${g.turn()}K`)?.[0] ?? null : null;
      return { moves: by, turn: g.turn(), check: k };
    } catch { return { moves: {} as Record<string, Move[]>, turn: null, check: null }; }
  }, [fen, can, dests, pieces]);

  useEffect(() => { setSel(null); setDrag(null); setPromo(null); }, [fen, can]);

  const mine = (sq: string) => Boolean(dests ? dests[sq] : can && pieces[sq] && pieces[sq][0] === turn && (can === 'both' || can === turn));
  const targets = (sq: string | null): string[] => (!sq ? [] : dests ? dests[sq] ?? [] : (moves[sq] ?? []).map((m) => m.to));

  function attempt(from: string, to: string, promotion?: string): boolean {
    if (dests) { if (!dests[from]?.includes(to)) return false; setSel(null); onMove?.({ from, to, san: '', uci: from + to }); return true; }
    const ms = (moves[from] ?? []).filter((m) => m.to === to);
    if (!ms.length) return false;
    if (ms[0].promotion && !promotion) { setPromo({ from, to }); setSel(null); return true; }
    const m = ms.find((x) => !promotion || x.promotion === promotion)!;
    setSel(null); setPromo(null);
    onMove?.({ from, to, promotion: m.promotion, san: m.san, uci: from + to + (m.promotion ?? '') });
    return true;
  }
  function tap(sq: string) {
    onSquare?.(sq);
    if (sel && sel !== sq && attempt(sel, sq)) return;
    setSel(mine(sq) && sel !== sq ? sq : null);
  }
  const at = (e: { clientX: number; clientY: number }): string | null => {
    const r = box.current!.getBoundingClientRect(); const x = Math.floor(((e.clientX - r.left) / r.width) * 8), y = Math.floor(((e.clientY - r.top) / r.height) * 8);
    if (x < 0 || y < 0 || x > 7 || y > 7) return null;
    return side === 'w' ? FILES[x] + (8 - y) : FILES[7 - x] + (y + 1);
  };
  const start = useRef<{ sq: string; x: number; y: number; was: boolean } | null>(null);

  function down(e: React.PointerEvent) {
    if (promo || e.button) return;
    const sq = at(e); if (!sq) return;
    if (mine(sq)) {
      start.current = { sq, x: e.clientX, y: e.clientY, was: sel === sq };
      if (sel && sel !== sq && targets(sel).includes(sq)) { start.current = null; return; }
      setSel(sq); box.current!.setPointerCapture(e.pointerId);
    }
  }
  function moveP(e: React.PointerEvent) {
    const s = start.current; if (!s) return;
    if (!drag && Math.hypot(e.clientX - s.x, e.clientY - s.y) < 6) return;
    const r = box.current!.getBoundingClientRect();
    setDrag({ sq: s.sq, x: ((e.clientX - r.left) / r.width) * 8 - 0.5, y: ((e.clientY - r.top) / r.height) * 8 - 0.5, moved: true });
  }
  function up(e: React.PointerEvent) {
    const s = start.current; start.current = null;
    const sq = at(e);
    if (drag) { setDrag(null); if (sq && sq !== drag.sq) { if (attempt(drag.sq, sq)) onSquare?.(sq); } return; }
    if (!sq) return;
    if (s && s.sq === sq) { onSquare?.(sq); if (s.was) setSel(null); return; }
    if (!s) tap(sq);
  }
  function key(e: React.KeyboardEvent) {
    const d: Record<string, [number, number]> = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
    if (e.key === 'Escape') { setSel(null); setPromo(null); return; }
    if (!d[e.key]) return;
    e.preventDefault(); const k = side === 'w' ? 1 : -1; const f = FILES.indexOf(focus[0]) + d[e.key][0] * k, r = +focus[1] + d[e.key][1] * k;
    if (f < 0 || f > 7 || r < 1 || r > 8) return;
    const n = FILES[f] + r; setFocus(n); box.current!.querySelector<HTMLElement>(`[data-sq=${n}]`)?.focus();
  }

  const squares = useMemo(() => { const out: string[] = []; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) out.push(side === 'w' ? FILES[x] + (8 - y) : FILES[7 - x] + (y + 1)); return out; }, [side]);
  const hints = prefs.mosse ? targets(sel) : [];
  const showCoords = coords ?? prefs.coordinate;
  return (
    <div className="sc" role="group" aria-label={label} ref={box} onPointerDown={down} onPointerMove={moveP} onPointerUp={up} onPointerCancel={() => { start.current = null; setDrag(null); }} onKeyDown={key}>
      <div className="sc-case">
        {squares.map((q, i) => {
          const dark = (FILES.indexOf(q[0]) + +q[1]) % 2 === 1; const p = pieces[q];
          const cls = ['cs', dark && 'sc-n', last && (last.slice(0, 2) === q || last.slice(2, 4) === q) && 'ul', sel === q && 'sl', check === q && 'sk', marks[q] && `m-${marks[q]}`, hints.includes(q) && (p ? 'pr' : 'dv')].filter(Boolean).join(' ');
          return (
            <button key={q} type="button" className={cls} data-sq={q} tabIndex={focus === q ? 0 : -1} onFocus={() => setFocus(q)}
              onClick={(e) => { if (e.detail === 0) tap(q); }}
              aria-label={`${q}${p ? `, ${PEZZO[p[1].toLowerCase()]} ${p[0] === 'w' ? 'bianco' : 'nero'}` : ''}${hints.includes(q) ? ', mossa possibile' : ''}`} aria-pressed={sel === q || undefined}>
              {showCoords && i % 8 === 0 && <i className="cr">{q[1]}</i>}{showCoords && i > 55 && <i className="cf">{q[0]}</i>}
            </button>
          );
        })}
      </div>
      <div className={`sc-pz ${blind ? 'cieca' : ''}`} aria-hidden="true">
        {toks.current.map((t) => (
          <div key={t.id} className={`tk ${drag?.sq === t.sq ? 'tr' : ''}`} style={drag?.sq === t.sq ? place([drag.x, drag.y]) : place(xy(t.sq, side))}><Pezzo p={t.p} /></div>
        ))}
      </div>
      {arrows.length > 0 && (
        <svg className="sc-fr" viewBox="0 0 8 8" aria-hidden="true">
          {arrows.map((a, i) => { const [x1, y1] = xy(a.from, side), [x2, y2] = xy(a.to, side); const l = Math.hypot(x2 - x1, y2 - y1) || 1, dx = (x2 - x1) / l, dy = (y2 - y1) / l; const ex = x2 + 0.5 - dx * 0.38, ey = y2 + 0.5 - dy * 0.38;
            return <g key={i} className={`fr-${a.tone ?? 'idea'}`}><line x1={x1 + 0.5 + dx * 0.28} y1={y1 + 0.5 + dy * 0.28} x2={ex} y2={ey} /><polygon points={`${x2 + 0.5 - dx * 0.08},${y2 + 0.5 - dy * 0.08} ${ex - dy * 0.24},${ey + dx * 0.24} ${ex + dy * 0.24},${ey - dx * 0.24}`} /></g>; })}
        </svg>
      )}
      {promo && (
        <div className="promo" role="dialog" aria-label="Scegli il pezzo" onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}>
          {(['q', 'n', 'r', 'b'] as PieceType[]).map((t, i) => <button key={t} type="button" autoFocus={i === 0} aria-label={PEZZO[t]} onClick={() => attempt(promo.from, promo.to, t)}><Pezzo p={(turn ?? 'w') + t.toUpperCase()} /></button>)}
          <button type="button" className="annulla" onClick={() => setPromo(null)}>Annulla</button>
        </div>
      )}
    </div>
  );
}
export type { Square };
