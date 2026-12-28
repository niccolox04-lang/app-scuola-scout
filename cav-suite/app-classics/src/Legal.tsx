// Le pagine legali ora vivono sul sito principale CAV (cav-hub): qui solo i collegamenti.
import { LEGAL_URL } from "./legal/config";

export const LegalLinks = () => (
  <span className="legal-links">
    <a href={LEGAL_URL.privacy} target="_blank" rel="noopener">Privacy</a>
    <a href={LEGAL_URL.termini} target="_blank" rel="noopener">Termini</a>
    <a href={LEGAL_URL.cookie} target="_blank" rel="noopener">Cookie</a>
    <a href={LEGAL_URL.contatti} target="_blank" rel="noopener">Contatti</a>
  </span>
);
