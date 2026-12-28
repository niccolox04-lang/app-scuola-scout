import type { ReactNode } from "react";
import { HUB_URL, LEGAL_URL } from "../lib/format";

const NAV: [string, string][] = [
  ["library", "📚 Biblioteca"],
  ["upload", "⬆️ Carica"],
  ["favorites", "⭐ Preferiti"],
  ["raccolte", "🗂 Raccolte"],
  ["studia", "🧠 Studia"],
  ["account", "👤 Profilo"],
];

// Barra in basso (solo telefono): le 5 sezioni di uso quotidiano. "Preferiti" resta tra gli ambiti della Biblioteca.
const TAB: [string, string, string][] = [
  ["library", "📚", "Biblioteca"],
  ["raccolte", "🗂", "Raccolte"],
  ["upload", "⬆️", "Carica"],
  ["studia", "🧠", "Studia"],
  ["account", "👤", "Profilo"],
];

export function Shell({ route, children }: { route: string; children: ReactNode }) {
  return (
    <>
      <header className="topbar">
        <a href="#/library" className="brand">Cav Materials</a>
        <button type="button" className="pill topbar-help" onClick={() => window.dispatchEvent(new Event("cav-tutorial-open"))} aria-label="Come si usa questa app">❔</button>
        <nav className="nav nav-desk" aria-label="Navigazione principale">
          {NAV.map(([r, label]) => (
            <a key={r} href={`#/${r}`} className={`pill ${route === r ? "pill-on" : ""}`} aria-current={route === r ? "page" : undefined}>{label}</a>
          ))}
          <button type="button" className="pill" onClick={() => window.dispatchEvent(new Event("cav-tutorial-open"))} aria-label="Come si usa questa app">❔ Come si usa</button>
        </nav>
      </header>
      <main className="page cav-enter" key={route} id="contenuto">{children}</main>
      <footer className="page" style={{ textAlign: "center", fontSize: ".85rem", opacity: .8, paddingTop: 0 }}>
        <a href={LEGAL_URL.privacy} target="_blank" rel="noopener">Privacy</a> · <a href={LEGAL_URL.termini} target="_blank" rel="noopener">Termini e regole</a> · <a href={`${HUB_URL}/contatti.html`} target="_blank" rel="noopener">Contatti</a>
      </footer>
      <nav className="tabbar" aria-label="Sezioni">
        {TAB.map(([r, ico, label]) => (
          <a key={r} href={`#/${r}`} className={`tab ${route === r ? "on" : ""} ${r === "upload" ? "tab-main" : ""}`} aria-current={route === r ? "page" : undefined}>
            <span className="tab-i" aria-hidden="true">{ico}</span><span className="tab-l">{label}</span>
          </a>
        ))}
      </nav>
    </>
  );
}
