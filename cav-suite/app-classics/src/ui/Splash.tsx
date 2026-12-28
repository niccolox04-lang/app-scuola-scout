import { useEffect, useState } from "react";
import { Mark } from "./Logo";

const PHRASES = ["Festina lente", "Per aspera ad astra", "Ἓν οἶδα ὅτι οὐδὲν οἶδα", "Repetitio est mater studiorum", "Γνῶθι σεαυτόν", "Carpe diem"];

// Schermata di avvio con barra di caricamento vera: aspetta font e blocchi dell'app (preload), minimo ~1,2 s.
export default function Splash({ tasks, onDone }: { tasks: Promise<unknown>[]; onDone: () => void }) {
  const [p, setP] = useState(4), [out, setOut] = useState(false), [ph] = useState(() => PHRASES[Math.floor(Math.random() * PHRASES.length)]);
  useEffect(() => {
    document.getElementById("boot")?.remove();
    let dead = false, ready = false;
    const t0 = performance.now();
    Promise.all([...tasks.map((t) => Promise.resolve(t).catch(() => null)), new Promise((r) => setTimeout(r, 1100))]).then(() => { ready = true; });
    const id = window.setInterval(() => {
      if (dead) return;
      setP((v) => {
        const cap = ready ? 100 : 88, step = ready ? 9 : Math.max(0.6, (cap - v) * 0.05);
        const nv = Math.min(cap, v + step);
        if (nv >= 100) { window.clearInterval(id); setTimeout(() => { setOut(true); setTimeout(onDone, 650); }, 260); }
        return nv;
      });
      if (performance.now() - t0 > 6000) ready = true; // non restare mai bloccati
    }, 40);
    return () => { dead = true; window.clearInterval(id); };
  }, []); // eslint-disable-line
  return (
    <div role="status" aria-label="Caricamento in corso" className="fixed inset-0 z-[100] grid place-items-center px-6" style={{ background: "radial-gradient(800px 420px at 50% 38%, #1a2230 0%, #0d1116 70%)", color: "#ece7da", animation: out ? "splashOut .65s var(--ease) forwards" : undefined }}>
      <div className="w-full max-w-xs text-center">
        <div className="mx-auto w-fit" style={{ animation: "pop .8s var(--ease) both" }}><Mark size={92} /></div>
        <p className="mt-5 font-serif text-3xl font-semibold tracking-[.3em]" style={{ animation: "rise .8s .15s var(--ease) both" }}>CAV</p>
        <p className="mt-1 text-[11px] font-semibold tracking-[.38em] opacity-60" style={{ animation: "rise .8s .25s var(--ease) both" }}>CLASSICS</p>
        <div className="mx-auto mt-9 h-[3px] w-full overflow-hidden rounded-full" style={{ background: "#2b3440" }}>
          <div style={{ width: `${p}%`, height: "100%", background: "linear-gradient(90deg,#b32e48,#d8b45c)", transition: "width .12s linear", animation: "none", transform: "none" }} />
        </div>
        <div className="mt-2 flex justify-between text-[11px] tabular-nums opacity-60"><span>Carico l'aula…</span><span>{Math.round(p)}%</span></div>
        <div className="meander mx-auto mt-8 w-40" style={{ color: "#d8b45c" }} />
        <p className="mt-5 font-serif text-lg italic opacity-80" style={{ animation: "fade 1.4s .5s both" }}>{ph}</p>
      </div>
    </div>
  );
}
