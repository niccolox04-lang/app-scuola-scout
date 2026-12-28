import { lazy, Suspense, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/nunito";
import "@fontsource/bowlby-one";
import "@fontsource/gentium-plus";
import "./index.css";
import App from "./App";
import CookieNotice from "./ui/CookieNotice";
const Admin = lazy(() => import("./AdminPanel")); // caricato solo da #admin: non pesa sul bundle principale
document.getElementById("boot")?.remove();
import { LEGAL_URL } from "./legal/config";
// Pagine legali: non più in questa app, rimandano al sito principale
const LEGAL_REDIRECT: Record<string, string> = { privacy: LEGAL_URL.privacy, termini: LEGAL_URL.termini, cookie: LEGAL_URL.cookie, contatti: LEGAL_URL.contatti };
// Pagine pubbliche (#privacy, #termini...), pannello #admin, altrimenti l'app. L'avviso sull'archiviazione compare ovunque.
function Root() {
  const [h, setH] = useState(location.hash);
  useEffect(() => { const f = () => setH(location.hash); addEventListener("hashchange", f); return () => removeEventListener("hashchange", f); }, []);
  const k = h.slice(1);
  if (LEGAL_REDIRECT[k]) { location.replace(LEGAL_REDIRECT[k]); return null; }
  return <>{h === "#admin" ? <Suspense fallback={null}><Admin /></Suspense> : <App />}<CookieNotice /></>;
}
createRoot(document.getElementById("root")!).render(<Root />);
document.documentElement.dataset.ok = "1";

// Riflesso luminoso che segue il puntatore sulle schede (solo estetica, nessun effetto con tastiera/touch)
let raf = 0;
addEventListener("pointermove", (e) => {
  if (raf) return;
  raf = requestAnimationFrame(() => { raf = 0; const el = (e.target as HTMLElement | null)?.closest?.('[class*="rounded-xl"],.launcher') as HTMLElement | null; if (!el) return; const r = el.getBoundingClientRect(); el.style.setProperty("--mx", `${e.clientX - r.left}px`); el.style.setProperty("--my", `${e.clientY - r.top}px`); });
}, { passive: true });
