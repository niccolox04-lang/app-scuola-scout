import { getPrefs } from "./prefs";
// Piccolo bus di eventi: qualunque punto dell'app può lanciare toast, coriandoli e stato "caricamento" senza prop-drilling.
export type Tone = "xp" | "ok" | "err" | "info";
export type Ev = { t: "toast"; text: string; tone: Tone } | { t: "confetti"; power: number } | { t: "busy"; on: boolean } | { t: "focus"; on: boolean };
const subs = new Set<(e: Ev) => void>();
const emit = (e: Ev) => subs.forEach((f) => f(e));
export const onFx = (f: (e: Ev) => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const toast = (text: string, tone: Tone = "info") => { if (getPrefs().popups) emit({ t: "toast", text, tone }); };
export const confetti = (power = 1) => { if (getPrefs().popups) emit({ t: "confetti", power }); };
export const busy = (on: boolean) => emit({ t: "busy", on });
export const setFocus = (on: boolean) => emit({ t: "focus", on }); // modalità concentrazione: nasconde la navigazione durante gli esercizi

// Effetto "onda" sui pulsanti (microinterazione globale, un solo listener)
export function initRipple() {
  const h = (e: PointerEvent) => {
    const b = (e.target as HTMLElement | null)?.closest("button");
    if (!b || (b as HTMLButtonElement).disabled || b.dataset.noRipple !== undefined) return;
    const r = b.getBoundingClientRect(), d = Math.max(r.width, r.height) * 1.6, el = document.createElement("span");
    el.className = "ripple"; el.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX - r.left - d / 2}px;top:${e.clientY - r.top - d / 2}px`;
    b.appendChild(el); setTimeout(() => el.remove(), 650);
  };
  document.addEventListener("pointerdown", h, { passive: true });
  return () => document.removeEventListener("pointerdown", h);
}
export const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
