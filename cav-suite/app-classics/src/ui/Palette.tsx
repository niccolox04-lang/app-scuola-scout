import { useEffect, useRef, useState } from "react";
import Overlay from "./Overlay";
import { Icon } from "./Logo";

export type Cmd = { id: string; label: string; hint?: string; icon: string; run: () => void };
const nz = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// Tavolozza comandi (Ctrl+K): salta ovunque scrivendo poche lettere
export default function Palette({ open, onClose, cmds }: { open: boolean; onClose: () => void; cmds: Cmd[] }) {
  const [q, setQ] = useState(""), [a, setA] = useState(0), ref = useRef<HTMLInputElement>(null), list = cmds.filter((c) => nz(`${c.label} ${c.hint ?? ""}`).includes(nz(q)));
  useEffect(() => { if (open) { setQ(""); setA(0); setTimeout(() => ref.current?.focus(), 70); } }, [open]);
  useEffect(() => setA(0), [q]);
  const run = (c?: Cmd) => { if (!c) return; onClose(); setTimeout(c.run, 120); };
  const key = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setA((v) => Math.min(list.length - 1, v + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setA((v) => Math.max(0, v - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); run(list[a]); }
  };
  return (
    <Overlay open={open} onClose={onClose} title="">
      <div className="p-3">
        <div className="flex items-center gap-2 px-2" style={{ color: "var(--muted)" }}><Icon n="search" size={18} /><input ref={ref} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={key} placeholder="Cerca una sezione o un comando…" aria-label="Cerca" className="w-full !border-0 !bg-transparent px-1 py-2.5 text-base !shadow-none" style={{ color: "var(--text)" }} /></div>
        <ul role="listbox" className="mt-1 max-h-72 space-y-0.5 overflow-auto" style={{ borderTop: "1px solid var(--line)", paddingTop: 6 }}>
          {list.map((c, k) => <li key={c.id}><button role="option" aria-selected={k === a} onMouseMove={() => setA(k)} onClick={() => run(c)} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm" style={{ border: 0, background: k === a ? "var(--surface-2)" : "transparent", color: "var(--text)" }}><span style={{ color: k === a ? "var(--accent)" : "var(--muted)" }}><Icon n={c.icon as never} size={18} /></span><span className="flex-1 font-semibold">{c.label}</span>{c.hint && <span className="text-xs" style={{ color: "var(--muted)" }}>{c.hint}</span>}</button></li>)}
          {!list.length && <li className="px-3 py-6 text-center text-sm" style={{ color: "var(--muted)" }}>Nessun risultato per «{q}»</li>}
        </ul>
      </div>
    </Overlay>);
}
