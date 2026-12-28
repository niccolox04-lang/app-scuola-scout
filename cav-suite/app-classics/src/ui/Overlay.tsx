import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./Logo";

// Finestra modale (sheet dal basso su mobile) con animazione di uscita, Esc, click fuori e blocco dello scroll.
export default function Overlay({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title?: string; children: ReactNode; wide?: boolean }) {
  const [mounted, setMounted] = useState(open), [out, setOut] = useState(false), card = useRef<HTMLDivElement>(null), prev = useRef<Element | null>(null);
  useEffect(() => {
    if (open) { prev.current = document.activeElement; setMounted(true); setOut(false); }
    else if (mounted) { setOut(true); const t = setTimeout(() => { setMounted(false); (prev.current as HTMLElement | null)?.focus?.(); }, 220); return () => clearTimeout(t); }
  }, [open]); // eslint-disable-line
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", k); document.body.style.overflow = "hidden";
    setTimeout(() => card.current?.focus(), 30);
    return () => { document.removeEventListener("keydown", k); document.body.style.overflow = ""; };
  }, [open]); // eslint-disable-line
  if (!mounted) return null;
  return createPortal(
    <div className="ov-back" data-out={out} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={card} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className="ov-card outline-none" style={wide ? { width: "min(100%, 560px)" } : undefined}>
        {title && <div className="flex items-center justify-between px-5 pt-5"><h2 className="m-0">{title}</h2><button aria-label="Chiudi" onClick={onClose} className="grid h-8 w-8 place-items-center rounded-full" style={{ background: "var(--surface-2)", border: 0 }}><Icon n="x" size={16} /></button></div>}
        {children}
      </div>
    </div>, document.body);
}
