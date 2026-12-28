import { useEffect, useRef, useState } from 'react';
import type { TourStep } from './tourSteps';
import './tour.css';

// <dialog> nativo: gestisce focus e tasto Esc senza librerie.
export function TourDialog({ steps, onClose }: { steps: TourStep[]; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(0);
  const current = Math.min(index, steps.length - 1);
  const step = steps[current];
  const last = current === steps.length - 1;

  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
  }, []);

  const close = () => ref.current?.close();

  return (
    <dialog ref={ref} className="tr-dialog" aria-labelledby="tr-title" onClose={onClose}>
      <div className="tr-top">
        <span className="tr-count">Guida · {current + 1} di {steps.length}</span>
        <button type="button" className="tr-skip" onClick={close}>Salta</button>
      </div>
      <div className="tr-body" key={current} aria-live="polite">
        <span className="tr-icon">
          <svg width="46" height="46" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
            strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={step.icon} /></svg>
        </span>
        <h2 id="tr-title" className="tr-title">{step.title}</h2>
        <p className="tr-text">{step.text}</p>
        {step.points && <ul className="tr-points">{step.points.map((p) => <li key={p}>{p}</li>)}</ul>}
      </div>
      <div className="tr-dots" aria-hidden="true">
        {steps.map((s, i) => <span key={s.title} className={i === current ? 'on' : ''} />)}
      </div>
      <div className="tr-actions">
        <button type="button" className="sp-close is-back" disabled={current === 0} onClick={() => setIndex(current - 1)}>Indietro</button>
        <button type="button" className="sp-submit" onClick={last ? close : () => setIndex(current + 1)}>{last ? 'Inizia' : 'Avanti'}</button>
      </div>
    </dialog>
  );
}
