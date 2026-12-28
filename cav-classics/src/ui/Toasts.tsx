import { useEffect, useState } from "react";
import { onFx, type Tone } from "./fx";
import { Icon } from "./Logo";

type T = { id: number; text: string; tone: Tone };
let seq = 0;
export default function Toasts() {
  const [list, setList] = useState<T[]>([]);
  useEffect(() => onFx((e) => {
    if (e.t !== "toast") return;
    const id = ++seq; setList((l) => [...l.slice(-2), { id, text: e.text, tone: e.tone }]);
    setTimeout(() => setList((l) => l.filter((x) => x.id !== id)), 3200);
  }), []);
  return <div aria-live="polite" className="pointer-events-none fixed inset-x-0 z-[85] flex flex-col items-center gap-2 px-4" style={{ bottom: "calc(86px + env(safe-area-inset-bottom))" }}>
    {list.map((t) => (
      <div key={t.id} className="pointer-events-auto flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold shadow-xl" style={{ animation: "toastIn .4s var(--ease) both", background: t.tone === "xp" ? "var(--gold)" : "var(--surface)", color: t.tone === "xp" ? "#1a1305" : "var(--text)", border: `1px solid ${t.tone === "err" ? "#d6455a" : "var(--line)"}` }}>
        {t.tone === "xp" ? <Icon n="flame" size={16} fill /> : t.tone === "ok" ? <Icon n="check" size={16} /> : null}{t.text}
      </div>))}
  </div>;
}
