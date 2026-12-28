import { useState } from "react";
const KEY = "cav-classics:cookie-info";
const seen = () => { try { return localStorage.getItem(KEY) === "1"; } catch { return false; } };
// Avviso informativo: l'app usa solo archiviazione tecnica (nessun cookie di profilazione), quindi non c'e' nulla da rifiutare.
export default function CookieNotice() {
  const [hide, setHide] = useState(seen);
  if (hide) return null;
  return <div className="cookie-bar" role="region" aria-label="Informativa sull'archiviazione">
    <p>Usiamo solo archiviazione tecnica necessaria (accesso e preferenze). Nessun cookie di profilazione, analisi o pubblicità.</p>
    <span><a href="https://cav-hub.netlify.app/cookie.html" target="_blank" rel="noopener">Dettagli</a><button onClick={() => { try { localStorage.setItem(KEY, "1"); } catch { /* */ } setHide(true); }}>Ho capito</button></span></div>;
}
