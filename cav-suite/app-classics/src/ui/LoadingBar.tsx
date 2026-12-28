import { useEffect, useRef, useState } from "react";
import { busy, onFx } from "./fx";

// Barra sottile in alto, stile "nprogress": avanza da sola mentre qualcosa carica e scatta a 100 quando finisce.
export default function LoadingBar() {
  const [p, setP] = useState(0), [on, setOn] = useState(false), n = useRef(0), timer = useRef<number>(0), hide = useRef<number>(0);
  useEffect(() => onFx((e) => {
    if (e.t !== "busy") return;
    n.current = Math.max(0, n.current + (e.on ? 1 : -1));
    if (e.on && n.current === 1) {
      window.clearTimeout(hide.current); window.clearInterval(timer.current); setOn(true); setP(8);
      timer.current = window.setInterval(() => setP((v) => v + (92 - v) * 0.09), 140);
    }
    if (!e.on && n.current === 0) {
      window.clearInterval(timer.current); setP(100);
      hide.current = window.setTimeout(() => { setOn(false); setP(0); }, 380);
    }
  }), []);
  return <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-0 z-[90] h-[3px]" style={{ opacity: on ? 1 : 0, transition: "opacity .3s" }}>
    <div style={{ width: `${p}%`, height: "100%", background: "linear-gradient(90deg,var(--accent),var(--gold))", boxShadow: "0 0 12px var(--accent)", transition: "width .25s ease-out", transform: "none", animation: "none" }} />
  </div>;
}

// Fallback di Suspense: segnala "occupato" alla barra e mostra scheletri che pulsano
export function PageSkeleton() {
  useEffect(() => { busy(true); return () => busy(false); }, []);
  return <div className="space-y-4" aria-busy="true" aria-label="Caricamento">
    <div className="skeleton h-28" /><div className="skeleton h-44" /><div className="skeleton h-24" />
  </div>;
}
