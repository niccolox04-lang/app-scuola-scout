import { useState } from 'react';
import { LegalDialog } from './LegalDialog';
import { LEGAL_TITLE, type LegalDoc } from './legalText';

export function LegalLinks() {
  const [doc, setDoc] = useState<LegalDoc | null>(null);
  return (
    <footer className="lg-links">
      {(['privacy', 'terms'] as const).map((d) => (
        <button key={d} type="button" className="lg-link" onClick={() => setDoc(d)}>{LEGAL_TITLE[d]}</button>
      ))}
      {doc && <LegalDialog doc={doc} onClose={() => setDoc(null)} />}
    </footer>
  );
}
