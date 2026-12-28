import { lazy, Suspense, useEffect, useState } from "react";
import "@fontsource-variable/manrope";
import "@fontsource-variable/eb-garamond";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";
import LegalPage from "./Legal";
import CookieNotice from "./ui/CookieNotice";
const Admin = lazy(() => import("./AdminPanel")); // caricato solo da #admin: non pesa sul bundle principale
document.getElementById("boot")?.remove();
const LEGAL = ["privacy", "termini", "cookie", "regole", "contatti"];
// Pagine pubbliche (#privacy, #termini...), pannello #admin, altrimenti l'app. L'avviso sull'archiviazione compare ovunque.
function Root() {
  const [h, setH] = useState(location.hash);
  useEffect(() => { const f = () => setH(location.hash); addEventListener("hashchange", f); return () => removeEventListener("hashchange", f); }, []);
  const k = h.slice(1);
  return <>{LEGAL.includes(k) ? <LegalPage doc={k} /> : h === "#admin" ? <Suspense fallback={null}><Admin /></Suspense> : <App />}<CookieNotice /></>;
}
createRoot(document.getElementById("root")!).render(<Root />);

// Riflesso luminoso che segue il puntatore sulle schede (solo estetica, nessun effetto con tastiera/touch)
let raf = 0;
addEventListener("pointermove", (e) => {
  if (raf) return;
  raf = requestAnimationFrame(() => { raf = 0; const el = (e.target as HTMLElement | null)?.closest?.('[class*="rounded-xl"],.launcher') as HTMLElement | null; if (!el) return; const r = el.getBoundingClientRect(); el.style.setProperty("--mx", `${e.clientX - r.left}px`); el.style.setProperty("--my", `${e.clientY - r.top}px`); });
}, { passive: true });
