import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Pezzo } from '../scacchiera/Scacchiera.tsx';
import { go } from '../lib/rotta.ts';
import type { Card, PieceType } from '../lib/tipi.ts';
import { Icona, type NomeIcona } from './Icona.tsx';
import { Camillo, type Umore } from './Camillo.tsx';

export const COLORI = ['indaco', 'viola', 'rosa', 'menta', 'cielo', 'corallo'];
export const Avatar = ({ piece = 'p', color = 'indaco', online }: { piece?: PieceType; color?: string; online?: boolean }) => (
  <span className={`avatar av-${color}`}><Pezzo p={`w${piece.toUpperCase()}`} />{online && <span className="punto" title="In linea" />}</span>
);
export function Giocatore({ c, sub, link = true }: { c: Card; sub?: ReactNode; link?: boolean }) {
  if (!c.nickname) return <span className="gioc"><Avatar color="grigio" /><span><b>Account eliminato</b></span></span>;
  const body = <><Avatar piece={c.piece} color={c.color} online={c.online} /><span><b>{c.nickname}</b><small>{sub ?? [c.class, c.rating].filter(Boolean).join(' · ')}</small></span></>;
  return link ? <A to={`/giocatore/${c.nickname}`} className="gioc">{body}</A> : <span className="gioc">{body}</span>;
}
export const A = ({ to, children, className, ...r }: { to: string; children: ReactNode; className?: string } & React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
  <a href={to} className={className} {...r} onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); r.onClick?.(e); go(to); }}>{children}</a>
);
interface TastoP extends React.ButtonHTMLAttributes<HTMLButtonElement> { tono?: 'indaco' | 'menta' | 'rosa' | 'corallo' | 'chiaro' | 'testo'; icona?: NomeIcona; attesa?: boolean; largo?: boolean }
export const Tasto = ({ tono = 'indaco', icona, attesa, largo, children, className = '', disabled, ...r }: TastoP) => (
  <button type="button" {...r} disabled={disabled || attesa} aria-busy={attesa || undefined} className={`tasto t-${tono} ${largo ? 'largo' : ''} ${className}`}>{attesa ? <span className="gira" /> : icona && <Icona n={icona} />}{children}</button>
);
export const Barra = ({ v, max, label }: { v: number; max: number; label: string }) => (
  <div className="barra" role="progressbar" aria-label={label} aria-valuenow={v} aria-valuemin={0} aria-valuemax={max}><i style={{ transform: `scaleX(${max ? Math.min(1, v / max) : 0})` }} /></div>
);
export function Scelte<T extends string | number>({ value, onChange, options, label, className = '' }: { value: T; onChange: (v: T) => void; options: { v: T; t: ReactNode; s?: string; aria?: string }[]; label: string; className?: string }) {
  return <div className={`scelte ${className}`} role="group" aria-label={label}>{options.map((o) => <button type="button" key={o.v} aria-label={o.aria} aria-pressed={o.v === value} onClick={() => onChange(o.v)}>{o.t}{o.s && <small>{o.s}</small>}</button>)}</div>;
}
export function Dialogo({ open, onClose, title, children, testa, className = '' }: { open: boolean; onClose: () => void; title: string; children: ReactNode; testa?: ReactNode; className?: string }) {
  const r = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = r.current!; if (open && !d.open) d.showModal(); if (!open && d.open) d.close(); }, [open]);
  return <dialog ref={r} className={`dialogo ${className}`} aria-label={title} onClose={onClose} onClick={(e) => { if (e.target === r.current) onClose(); }}>{open && <>{testa}<div><header><h2>{title}</h2><button type="button" className="tondo" aria-label="Chiudi" onClick={onClose}><Icona n="chiudi" /></button></header>{children}</div></>}</dialog>;
}
export const Vuoto = ({ children, umore = 'pensa', azione }: { children: ReactNode; umore?: Umore; azione?: ReactNode }) => <div className="vuoto"><Camillo umore={umore} /><p>{children}</p>{azione}</div>;
export const Caricamento = ({ t = 'Un attimo…' }: { t?: string }) => <div className="caricamento" role="status"><Camillo umore="pensa" /><p>{t}</p></div>;
export const Guasto = ({ testo, riprova }: { testo: string; riprova: () => void }) => <Vuoto umore="triste" azione={<Tasto icona="ripeti" onClick={riprova}>Riprova</Tasto>}>{testo}</Vuoto>;

/** Carica dati dal server, con errore e nuovo tentativo già gestiti. */
export function useDati<T>(load: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null); const [err, setErr] = useState<string | null>(null); const [n, setN] = useState(0);
  useEffect(() => { let on = true; setErr(null); load().then((d) => on && setData(d)).catch((e) => on && setErr(e.message)); return () => { on = false; }; }, [...deps, n]);
  return { data, err, setData, reload: () => setN((x) => x + 1) };
}
export function Coriandoli() {
  const bits = useRef(Array.from({ length: 36 }, (_, i) => ({ x: Math.random() * 100, d: Math.random() * 0.5, r: Math.random() * 540 - 270, c: i % 5, w: Math.random() * 40 - 20 }))).current;
  return <div className="coriandoli" aria-hidden="true">{bits.map((b, i) => <i key={i} className={`c${b.c}`} style={{ left: `${b.x}%`, animationDelay: `${b.d}s`, ['--r' as string]: `${b.r}deg`, ['--w' as string]: `${b.w}px` }} />)}</div>;
}
/** Numero che sale fino al valore finale. */
export function Conta({ a }: { a: number }) {
  const [v, setV] = useState(() => (document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches ? a : 0));
  useEffect(() => { if (v === a) return; const t0 = performance.now(); let f = 0; const passo = (t: number) => { const k = Math.min(1, (t - t0) / 900); setV(Math.round(a * (1 - (1 - k) ** 3))); if (k < 1) f = requestAnimationFrame(passo); }; f = requestAnimationFrame(passo); const fine = setTimeout(() => setV(a), 1300); return () => { cancelAnimationFrame(f); clearTimeout(fine); }; }, [a]);
  return <>{v}</>;
}
export const Testata = ({ t, s, indietro, children }: { t: string; s?: ReactNode; indietro?: string; children?: ReactNode }) => (
  <header className="testata">{indietro && <A to={indietro} className="tondo" aria-label="Indietro"><Icona n="dietro" /></A>}<div><h1>{t}</h1>{s && <p>{s}</p>}</div>{children}</header>
);
