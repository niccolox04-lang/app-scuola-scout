import { useEffect, useState } from "react";
import { toast } from "../lib/toast";

const WORK = 25 * 60;
const BREAK = 5 * 60;

export function Pomodoro() {
  const [mode, setMode] = useState<"lavoro" | "pausa">("lavoro");
  const [left, setLeft] = useState(WORK);
  const [running, setRunning] = useState(false);
  const [cicli, setCicli] = useState(0);

  useEffect(() => {
    if (!running) return;
    const t = window.setInterval(() => setLeft((l) => Math.max(0, l - 1)), 1000);
    return () => window.clearInterval(t);
  }, [running]);

  useEffect(() => {
    if (left > 0) return;
    if (mode === "lavoro") {
      setCicli((c) => c + 1);
      setMode("pausa");
      setLeft(BREAK);
      toast("Pomodoro completato: pausa di 5 minuti", "ok");
    } else {
      setMode("lavoro");
      setLeft(WORK);
      setRunning(false);
      toast("Pausa finita: si torna a studiare", "info");
    }
  }, [left, mode]);

  const total = mode === "lavoro" ? WORK : BREAK;
  const pct = Math.round(((total - left) / total) * 100);
  const mm = String(Math.floor(left / 60)).padStart(2, "0");
  const ss = String(left % 60).padStart(2, "0");

  return (
    <section className="card pomodoro" aria-label="Timer di studio">
      <div className="pomo-head">
        <h3>Pomodoro</h3>
        <span className="chip">{mode === "lavoro" ? "Studio" : "Pausa"} · cicli {cicli}</span>
      </div>
      <div className="pomo-time" role="timer" aria-label={`${mm} minuti e ${ss} secondi`}>{mm}:{ss}</div>
      <div className="pomo-bar" aria-hidden="true"><span style={{ width: `${pct}%` }} /></div>
      <div className="actions">
        <button className="btn btn-sm" onClick={() => setRunning((r) => !r)}>{running ? "⏸ Pausa" : "▶ Avvia"}</button>
        <button className="pill" onClick={() => { setRunning(false); setMode("lavoro"); setLeft(WORK); }}>↺ Reset</button>
      </div>
    </section>
  );
}
