import { DOCS } from "./legal/docs";
import { LEGAL_VERSION } from "./legal/config";
const ORDER = [["privacy", "Privacy"], ["termini", "Termini"], ["cookie", "Cookie"], ["regole", "Regole Ripetizioni"], ["contatti", "Contatti"]];
// Pagine pubbliche (visibili anche senza account): #privacy #termini #cookie #regole #contatti
export default function LegalPage({ doc }: { doc: string }) {
  const d = DOCS[doc];
  if (!d) return null;
  return <div className="legal"><a className="legal-back" href="#" onClick={(e) => { e.preventDefault(); history.pushState("", "", location.pathname); dispatchEvent(new HashChangeEvent("hashchange")); }}>← Torna all'app</a>
    <h1>{d.title}</h1><p className="legal-ver">Versione del {LEGAL_VERSION}</p>
    {d.sections.map(([h, b]) => <section key={h}><h2>{h}</h2>{b.split("\n").map((l, i) => <p key={i}>{l}</p>)}</section>)}
    <nav className="legal-nav" aria-label="Altri documenti">{ORDER.filter(([k]) => k !== doc).map(([k, l]) => <a key={k} href={`#${k}`}>{l}</a>)}</nav></div>;
}
export const LegalLinks = () => <span className="legal-links">{ORDER.map(([k, l]) => <a key={k} href={`#${k}`}>{l}</a>)}</span>;
