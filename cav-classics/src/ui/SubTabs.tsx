import { useLayoutEffect, useRef, useState } from "react";

// Sotto-schede con pillola che scivola (sostituisce le file di pulsanti)
export default function SubTabs<T extends string>({ items, value, onChange }: { items: readonly (readonly [T, string])[]; value: T; onChange: (v: T) => void }) {
  const box = useRef<HTMLDivElement>(null), [p, setP] = useState({ x: 0, w: 0 });
  useLayoutEffect(() => {
    const m = () => { const b = box.current?.querySelector<HTMLElement>("[aria-selected=true]"); if (b) { setP({ x: b.offsetLeft, w: b.offsetWidth }); b.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" }); } };
    m(); addEventListener("resize", m); return () => removeEventListener("resize", m);
  }, [value]);
  return (
    <div ref={box} role="tablist" className="subtabs">
      <span className="subtabs-pill" style={{ transform: `translateX(${p.x}px)`, width: p.w }} />
      {items.map(([k, l]) => <button key={k} role="tab" aria-selected={value === k} onClick={() => onChange(k)}>{l}</button>)}
    </div>);
}
