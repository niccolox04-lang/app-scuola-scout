import { useEffect, useRef } from 'react';
import { it } from '../../lib/formato.ts';
import { Icona } from '../../ui/Icona.tsx';

export function Mosse({ sans, startFen, at, vai, voti }: { sans: string[]; startFen?: string; at: number; vai: (n: number) => void; voti?: (string | undefined)[] }) {
  const box = useRef<HTMLOListElement>(null); const off = startFen?.split(' ')[1] === 'b' ? 1 : 0; const n0 = Number(startFen?.split(' ')[5] ?? 1) || 1;
  useEffect(() => { const b = box.current; const e = b?.querySelector<HTMLElement>('[aria-current]'); if (b && e) b.scrollTop = e.offsetTop - b.clientHeight / 2; }, [at, sans.length]);
  useEffect(() => { const k = (e: KeyboardEvent) => { if ((e.target as HTMLElement).closest('input,.sc,dialog')) return; if (e.key === 'ArrowLeft') vai(Math.max(0, at - 1)); if (e.key === 'ArrowRight') vai(Math.min(sans.length, at + 1)); }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [at, sans.length]);
  if (!sans.length) return null;
  return <div className="mosse"><ol ref={box}>{sans.map((s, i) => { const k = i + off; return <li key={i}>{k % 2 === 0 || i === 0 ? <span>{n0 + (k >> 1)}{k % 2 ? '…' : '.'}</span> : null}<button type="button" aria-current={at === i + 1 ? 'true' : undefined} className={voti?.[i] ? `v-${voti[i]}` : ''} onClick={() => vai(i + 1)}>{it(s)}</button></li>; })}</ol><div className="mosse-t"><button type="button" className="tondo" aria-label="Inizio" disabled={at === 0} onClick={() => vai(0)}><Icona n="ripeti" /></button><button type="button" className="tondo" aria-label="Mossa precedente" disabled={at === 0} onClick={() => vai(at - 1)}><Icona n="dietro" /></button><button type="button" className="tondo" aria-label="Mossa successiva" disabled={at >= sans.length} onClick={() => vai(at + 1)}><Icona n="avanti" /></button></div></div>;
}
