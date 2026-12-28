import { useEffect, useRef, useState } from "react";

// Numero che "scorre" fino al valore (ease-out)
export function CountUp({ to, ms = 900 }: { to: number; ms?: number }) {
  const [v, setV] = useState(0), from = useRef(0);
  useEffect(() => {
    const a = from.current, t0 = performance.now(); let raf = 0;
    const f = (t: number) => { const k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3); setV(Math.round(a + (to - a) * e)); if (k < 1) raf = requestAnimationFrame(f); else from.current = to; };
    raf = requestAnimationFrame(f); return () => cancelAnimationFrame(raf);
  }, [to, ms]);
  return <>{v}</>;
}

// Anello di avanzamento (rango)
export function Ring({ value, size = 132, stroke = 9, children }: { value: number; size?: number; stroke?: number; children?: React.ReactNode }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, [on, setOn] = useState(false);
  useEffect(() => { const t = setTimeout(() => setOn(true), 120); return () => clearTimeout(t); }, []);
  return <div className="xp-ring relative grid shrink-0 place-items-center" style={{ width: size, height: size }}>
    <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line)" strokeWidth={stroke} />
      <circle className="ring-fg" cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--accent)" strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={on ? c * (1 - Math.min(1, Math.max(0, value))) : c} style={{ filter: "drop-shadow(0 0 6px color-mix(in oklab, var(--accent) 60%, transparent))" }} />
    </svg>
    <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
  </div>;
}

export function Bar({ value, gold }: { value: number; gold?: boolean }) {
  const v = Math.min(100, Math.max(0, value));
  return <div className="h-2 overflow-hidden rounded-full" style={{ background: "var(--surface-2)" }} role="progressbar" aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100}>
    <div className="h-2 rounded-full" style={{ width: `${v}%`, background: gold ? "linear-gradient(90deg,var(--gold),#f1d58a)" : "var(--accent)" }} />
  </div>;
}
