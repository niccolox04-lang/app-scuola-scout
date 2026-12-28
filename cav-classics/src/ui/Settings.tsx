import Overlay from "./Overlay";
import { setPrefs, usePrefs } from "./prefs";
import { sfx } from "./sound";

function Row({ label, hint, on, set }: { label: string; hint: string; on: boolean; set: (v: boolean) => void }) {
  return <div className="flex items-center justify-between gap-4 py-3" style={{ borderTop: "1px solid var(--line)" }}>
    <div><p className="font-semibold">{label}</p><p className="text-xs" style={{ color: "var(--muted)" }}>{hint}</p></div>
    <button role="switch" aria-checked={on} aria-label={label} data-on={on} onClick={() => set(!on)} className="switch" data-no-ripple><span /></button>
  </div>;
}
const KEYS: [string, string][] = [["Ctrl + K", "cerca e salta ovunque"], ["Alt + 1…6", "cambia sezione"], ["1–4", "scegli la risposta"], ["Invio", "verifica / avanti"]];

export default function Settings({ open, onClose, onTour }: { open: boolean; onClose: () => void; onTour: () => void }) {
  const p = usePrefs();
  return (
    <Overlay open={open} onClose={onClose} title="Impostazioni">
      <div className="px-5 pb-5 pt-2 text-sm">
        <Row label="Suoni" hint="Brevi note per risposte giuste e sbagliate" on={p.sound} set={(v) => { setPrefs({ sound: v }); if (v) sfx("ok"); }} />
        <Row label="Vibrazione" hint="Solo su telefono" on={p.haptics} set={(v) => setPrefs({ haptics: v })} />
        <Row label="Riduci le animazioni" hint="Meno movimento, più calma" on={p.reduce} set={(v) => setPrefs({ reduce: v })} />
        <div className="py-3" style={{ borderTop: "1px solid var(--line)" }}>
          <p className="font-semibold">Dimensione del testo</p>
          <div className="mt-2 grid grid-cols-3 gap-2">{(["Piccolo", "Normale", "Grande"] as const).map((l, k) => <button key={l} aria-pressed={p.size === k} onClick={() => setPrefs({ size: k as 0 | 1 | 2 })} className="chipbtn" style={{ fontSize: 12 + k * 2 }}>{l}</button>)}</div>
        </div>
        <div className="py-3" style={{ borderTop: "1px solid var(--line)" }}>
          <p className="font-semibold">Scorciatoie</p>
          <ul className="mt-2 space-y-1.5">{KEYS.map(([k, d]) => <li key={k} className="flex items-center justify-between gap-3"><span style={{ color: "var(--muted)" }}>{d}</span><kbd className="kbd">{k}</kbd></li>)}</ul>
        </div>
        <button onClick={() => { onClose(); setTimeout(onTour, 250); }} className="btn-ghost w-full">Rivedi il tutorial</button>
      </div>
    </Overlay>);
}
