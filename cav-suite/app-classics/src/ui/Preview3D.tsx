// Anteprima 3D interattiva della pagina di accesso: segue il puntatore, e i suoi elementi si possono usare.
import { useRef, useState } from "react";

export default function Preview3D() {
  const ref = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(1), [showAi, setShowAi] = useState(true), [flip, setFlip] = useState(false);
  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = ref.current; if (!el || e.pointerType === "touch") return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    el.style.setProperty("--rx", `${(-y * 12).toFixed(2)}deg`);
    el.style.setProperty("--ry", `${(x * 16).toFixed(2)}deg`);
  };
  const reset = () => { const el = ref.current; if (!el) return; el.style.setProperty("--rx", "0deg"); el.style.setProperty("--ry", "0deg"); };
  const state = (k: number) => (k < step ? "done" : k === step ? "open" : "locked");
  return <div className="p3d" ref={ref} onPointerMove={move} onPointerLeave={reset} aria-label="Anteprima interattiva dell'app">
    <div className="p3d-stage">
      <div className="p3d-card p3d-main">
        <div className="p3d-nodes">
          {[1, 2, 3].map((k) => <button key={k} type="button" className="p3d-node" data-s={state(k)} aria-label={`Lezione ${k}: ${state(k) === "done" ? "completata" : state(k) === "open" ? "da fare" : "bloccata"}`}
            onClick={() => setStep(k === step ? Math.min(3, step + 1) : k)}>{state(k) === "done" ? "✓" : state(k) === "locked" ? "🔒" : k}</button>)}
        </div>
        <button type="button" className="p3d-bub me" onClick={() => setShowAi(!showAi)}>Spiegami l'ablativo assoluto</button>
        <div className="p3d-bub ai" data-open={showAi}>È un participio concordato con un nome. <b>✔ fonte verificata</b></div>
      </div>
      <button type="button" className="p3d-card p3d-chip" data-flip={flip} onClick={() => setFlip(!flip)} aria-label="Parola: cultura, tocca per l'etimologia">
        <span className="p3d-front"><b>cultura</b> · dal latino <i>colere</i></span>
        <span className="p3d-back">«coltivare, abitare, onorare»</span>
      </button>
    </div>
    <p className="p3d-hint">Muovi il mouse, oppure tocca i nodi, il messaggio e la parola.</p>
  </div>;
}
