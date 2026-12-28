import { useEffect, useRef, useState } from 'react';
import { LEGAL_TEXT, LEGAL_TITLE, type LegalDoc } from './legalText';
import { CONSENT_VERSIONS } from '../../services/authService';
import './legal.css';

// <dialog> nativo: gestisce focus e tasto Esc senza librerie.
export function LegalDialog({ doc, onClose }: { doc: LegalDoc; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
  }, []);

  function onScroll() {
    const el = ref.current;
    if (!el) return;
    const max = el.scrollHeight - el.clientHeight;
    setProgress(max > 0 ? Math.min(100, Math.round((el.scrollTop / max) * 100)) : 100);
  }
  const jump = (i: number) => ref.current?.querySelector(`#lg-s${i}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const sections = LEGAL_TEXT[doc];

  return (
    <dialog ref={ref} className="lg-dialog" aria-labelledby="lg-title" onClose={onClose} onScroll={onScroll}>
      <div className="lg-progress" aria-hidden="true"><span style={{ width: `${progress}%` }} /></div>
      <header className="lg-head">
        <h2 id="lg-title">{LEGAL_TITLE[doc]}</h2>
        <div className="lg-actions">
          <button type="button" className="sp-close" onClick={() => window.print()}>Stampa</button>
          <button type="button" className="sp-close is-close" onClick={() => ref.current?.close()}>Chiudi</button>
        </div>
      </header>
      <p className="lg-draft">Bozza in attesa di revisione · versione {CONSENT_VERSIONS[doc]}</p>
      <nav className="lg-toc" aria-label="Indice del documento">
        {sections.map((s, i) => <button key={s.title} type="button" className="lg-toc-item" onClick={() => jump(i)}>{s.title}</button>)}
      </nav>
      {sections.map((s, i) => (
        <section key={s.title} id={`lg-s${i}`}>
          <h3>{s.title}</h3>
          {s.body.map((p) => <p key={p}>{p}</p>)}
        </section>
      ))}
    </dialog>
  );
}
