import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

type Step = { sel?: string; tab?: string; title: string; body: string; cta?: string };
const STEPS: Step[] = [
  { tab: "Home", title: "Benvenuto in CAV Classics", body: "Un giro di meno di un minuto per vedere dove sta tutto. Puoi saltarlo adesso e riprenderlo quando vuoi dal Profilo, con il pulsante Tutorial." },
  { tab: "Home", sel: "[data-tour=lang]", title: "Latino o greco", body: "Cambia lingua da qui. Colori, esercizi e punteggio seguono la lingua scelta: ognuna ha i suoi XP e il suo rango." },
  { tab: "Home", sel: "[data-tour=progress]", title: "I tuoi progressi", body: "Gli XP arrivano solo dalle risposte corrette. L'anello mostra quanto manca al prossimo rango, la fiamma conta i giorni di fila." },
  { tab: "Home", sel: "[data-tour=nav]", title: "Le sezioni", body: "Percorso: lezioni a livelli. Studio: traduzione, memoria (prepara le interrogazioni) e Gramma. Scopri: Lectio, etimologie e brani. Ripetizioni: tutor del Cavour in chat anonima. Il timer 🕐 in alto è il Pomodoro con suoni per concentrarti." },
  { tab: "Home", sel: "[data-tour=tutor]", title: "Il Tutor AI", body: "Chiedi una forma, una costruzione, un dubbio. Può usare i tuoi errori recenti come contesto. Verifica sempre sul manuale: l'AI può sbagliare." },
  { tab: "Home", sel: "[data-tour=account]", title: "I tuoi progressi salvati", body: "Usi lo stesso account di CAV Hub: non serve registrarti di nuovo e ritrovi i progressi su ogni dispositivo." },
  { tab: "Home", title: "Tutto pronto", body: "Il modo migliore per iniziare è la prima lezione del Percorso: dieci minuti e guadagni i primi XP.", cta: "Vai al Percorso" },
];
type R = { x: number; y: number; w: number; h: number } | null;
export const TOUR_KEY = "cav-classics:tour:v1";
const STEP_KEY = "cav-classics:tour-step:v1";
const passoSalvato = () => { try { const n = Number(localStorage.getItem(STEP_KEY)); return n > 0 && n < STEPS.length ? n : 0; } catch { return 0; } };

export default function Tutorial({ open, onClose, go }: { open: boolean; onClose: (finished: boolean) => void; go: (tab: string) => void }) {
  const [i, setI] = useState(0), [r, setR] = useState<R>(null), card = useRef<HTMLDivElement>(null), [ch, setCh] = useState(200);
  const st = STEPS[i], last = i === STEPS.length - 1;

  const measure = useCallback(() => {
    const el = st.sel ? document.querySelector<HTMLElement>(st.sel) : null;
    if (!el) { setR(null); return; }
    const b = el.getBoundingClientRect(), pad = 8;
    setR({ x: b.left - pad, y: b.top - pad, w: b.width + pad * 2, h: b.height + pad * 2 });
  }, [st]);

  useEffect(() => { if (open) setI(passoSalvato()); }, [open]);
  useEffect(() => {
    if (!open) return;
    if (st.tab) go(st.tab);
    const t1 = setTimeout(() => { document.querySelector(st.sel ?? "x-none")?.scrollIntoView({ block: "center", behavior: "smooth" }); measure(); }, 60);
    const t2 = setTimeout(measure, 420), t3 = setTimeout(measure, 800);
    return () => { clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); };
  }, [open, i]); // eslint-disable-line
  useEffect(() => {
    if (!open) return;
    let raf = 0; const h = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(measure); };
    addEventListener("resize", h); addEventListener("scroll", h, true);
    return () => { removeEventListener("resize", h); removeEventListener("scroll", h, true); cancelAnimationFrame(raf); };
  }, [open, measure]);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose(false);
      if (e.key === "ArrowRight" || e.key === "Enter") next();
      if (e.key === "ArrowLeft") vai(Math.max(0, i - 1));
    };
    addEventListener("keydown", k); return () => removeEventListener("keydown", k);
  }); // eslint-disable-line
  useLayoutEffect(() => { if (card.current) setCh(card.current.offsetHeight); });

  const vai = (n: number) => { setI(n); try { localStorage.setItem(STEP_KEY, String(n)); } catch { /* */ } };
  const next = () => { if (last) { vai(0); onClose(true); if (st.cta) go("Learning Path"); } else vai(i + 1); };
  if (!open) return null;

  const vw = innerWidth, vh = innerHeight, cw = Math.min(vw - 24, 360);
  let left = (vw - cw) / 2, top = (vh - ch) / 2;
  if (r) {
    left = Math.min(vw - cw - 12, Math.max(12, r.x + r.w / 2 - cw / 2));
    const below = r.y + r.h + 16, above = r.y - ch - 16;
    top = below + ch < vh - 12 ? below : above > 12 ? above : Math.max(12, vh - ch - 90);
  }
  return (
    <div className="fixed inset-0 z-[96]" role="dialog" aria-modal="true" aria-label="Tutorial">
      <div className="absolute inset-0" onClick={() => undefined} style={{ background: r ? "transparent" : "rgba(4,7,11,.78)", transition: "background .4s" }} />
      {r && <div className="pointer-events-none absolute" style={{ left: r.x, top: r.y, width: r.w, height: r.h, borderRadius: 18, boxShadow: "0 0 0 9999px rgba(4,7,11,.78), 0 0 0 2px var(--accent), 0 0 28px 2px color-mix(in oklab, var(--accent) 55%, transparent)", transition: "all .5s cubic-bezier(.2,.8,.2,1)" }} />}
      <div ref={card} key={i} className="absolute rounded-2xl p-5 shadow-2xl" style={{ left, top, width: cw, background: "var(--surface)", border: "1px solid var(--line)", transition: "left .5s cubic-bezier(.2,.8,.2,1), top .5s cubic-bezier(.2,.8,.2,1)", animation: "pop .4s var(--ease) both" }}>
        <p className="text-xs font-semibold tabular-nums" style={{ color: "var(--muted)" }}>{i + 1} di {STEPS.length}</p>
        <h3 className="mt-1">{st.title}</h3>
        <p className="mt-2 text-sm" style={{ color: "var(--muted)" }}>{st.body}</p>
        <div className="mt-4 flex items-center justify-between gap-2">
          <div className="flex gap-1.5" aria-hidden="true">{STEPS.map((_, k) => <span key={k} style={{ width: k === i ? 18 : 6, height: 6, borderRadius: 6, background: k === i ? "var(--accent)" : "var(--line)", transition: "all .35s cubic-bezier(.2,.8,.2,1)" }} />)}</div>
          <div className="flex gap-2">
            {!last && <button onClick={() => onClose(false)} className="rounded-lg px-3 py-1.5 text-sm" style={{ background: "transparent", border: 0, color: "var(--muted)" }}>Salta</button>}
            {i > 0 && <button onClick={() => vai(i - 1)} className="rounded-lg border px-3 py-1.5 text-sm" style={{ borderColor: "var(--line)", background: "transparent" }}>Indietro</button>}
            <button autoFocus onClick={next} className="rounded-lg px-4 py-1.5 text-sm font-semibold text-white" style={{ background: "var(--accent)", border: 0 }}>{last ? st.cta ?? "Fine" : i === 0 ? "Inizia" : "Avanti"}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
