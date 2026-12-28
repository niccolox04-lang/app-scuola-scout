import Overlay from "./Overlay";
import { Icon } from "./Logo";
import { fmt, focus, LABEL, SOUNDS, useFocus, type Mode } from "./focus";
import type { State } from "../store";
import { today } from "../store";

export function FocusChip() {
  const f = useFocus();
  return <button className="chip" onClick={() => focus.open(true)} aria-label={f.running ? `Timer in corso: ${fmt(f.left)}` : "Apri il timer Pomodoro"} title="Timer Pomodoro" data-active={f.running}><Icon n="clock" size={15} />{f.running && <span className="tabular-nums">{fmt(f.left)}</span>}</button>;
}
const OPT: Record<Mode, number[]> = { work: [15, 25, 30, 45, 50], short: [3, 5, 10], long: [15, 20, 30] };
const ICON: Record<Mode, string> = { work: "🍅", short: "☕", long: "🌿" };

export default function FocusSheet({ s }: { s: State }) {
  const f = useFocus();
  const total = (f.mode === "work" ? f.work : f.mode === "short" ? f.short : f.long) * 60e3;
  const p = Math.min(1, Math.max(0, 1 - f.left / total)), R = 92, C = 2 * Math.PI * R;
  const toLong = 4 - (f.cycles % 4 || 4);
  return <Overlay open={f.open} onClose={() => focus.open(false)} title="Timer Pomodoro">
    <div className="pomo">
      <div className="pomo-modes" role="tablist" aria-label="Fase">
        {(["work", "short", "long"] as Mode[]).map((m) => <button key={m} role="tab" aria-selected={f.mode === m} data-on={f.mode === m} onClick={() => focus.mode(m)}><span aria-hidden="true">{ICON[m]}</span>{LABEL[m]}</button>)}
      </div>
      <div className="pomo-ring" data-running={f.running} data-mode={f.mode}>
        <svg viewBox="0 0 220 220" aria-hidden="true">
          <defs><linearGradient id="pomoGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stopColor="var(--accent)" /><stop offset="100%" stopColor="#f33f87" /></linearGradient></defs>
          <circle cx="110" cy="110" r={R} className="pomo-track" />
          <circle cx="110" cy="110" r={R} className="pomo-arc" stroke="url(#pomoGrad)" strokeDasharray={C} strokeDashoffset={C * (1 - p)} transform="rotate(-90 110 110)" />
        </svg>
        <div className="pomo-center"><div className="pomo-time" role="timer">{fmt(f.left)}</div><div className="pomo-label">{LABEL[f.mode]}</div></div>
      </div>
      <div className="pomo-actions">
        <button className="pomo-main" onClick={focus.toggle}>{f.running ? "Pausa" : f.left < total ? "Riprendi" : "Avvia"}</button>
        <button className="pomo-ghost" onClick={focus.reset}>Azzera</button>
      </div>
      <div className="pomo-stats">
        <div><b>{f.cycles}</b><span>cicli</span></div>
        <div><b>{s.focus?.[today()] ?? 0}</b><span>min oggi</span></div>
        <div><b>{toLong}</b><span>alla pausa lunga</span></div>
      </div>
      <details className="pomo-more">
        <summary>Durate e suoni</summary>
        <div className="pomo-lens">{(["work", "short", "long"] as const).map((k) => <label key={k}>{LABEL[k]}<select value={f[k]} onChange={(e) => focus.setLen(k, +e.target.value)}>{OPT[k].map((n) => <option key={n} value={n}>{n} min</option>)}</select></label>)}</div>
        <div className="pomo-sounds" role="group" aria-label="Suono">{SOUNDS.map(([k, l]) => <button key={k} data-on={f.music === k} onClick={() => focus.music(k)}>{l}</button>)}</div>
        {f.music === "file" && <input type="file" accept="audio/*" onChange={(e) => e.target.files?.[0] && focus.playFile(e.target.files[0])} />}
        <label className="pomo-vol">Volume<input type="range" min={0} max={1} step={0.05} value={f.vol} onChange={(e) => focus.vol(+e.target.value)} aria-label="Volume" /></label>
        <p className="pomo-note">I suoni sono generati dal browser, senza servizi esterni. «Un mio file» riproduce un brano che hai sul dispositivo: non viene caricato da nessuna parte.</p>
      </details>
    </div>
  </Overlay>;
}
