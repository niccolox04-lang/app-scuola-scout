import { useEffect, useRef } from "react";
import { onFx, reducedMotion } from "./fx";

type P = { x: number; y: number; vx: number; vy: number; r: number; vr: number; w: number; h: number; c: string; life: number; round: boolean };
const COLORS = ["#d8b45c", "#f1d58a", "#cf3d58", "#4b82ee", "#ece7da", "#2fa56f"];

// Coriandoli su canvas: si accende solo quando serve e si ferma da solo (nessun costo a riposo).
export default function Confetti() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!, ctx = cv.getContext("2d")!;
    let ps: P[] = [], raf = 0, dpr = 1;
    const size = () => { dpr = Math.min(2, window.devicePixelRatio || 1); cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; };
    size(); addEventListener("resize", size);
    const burst = (power: number) => {
      const n = Math.round(110 * power);
      for (let i = 0; i < n; i++) {
        const left = i % 2 === 0, a = -Math.PI / 2 + (left ? 1 : -1) * (0.15 + Math.random() * 0.55), sp = 9 + Math.random() * 11 * power;
        ps.push({ x: innerWidth * (left ? 0.1 : 0.9), y: innerHeight * 0.85, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: Math.random() * 6.28, vr: (Math.random() - 0.5) * 0.4, w: 5 + Math.random() * 6, h: 8 + Math.random() * 8, c: COLORS[Math.floor(Math.random() * COLORS.length)], life: 1, round: Math.random() < 0.25 });
      }
      if (!raf) raf = requestAnimationFrame(tick);
    };
    const tick = () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, innerWidth, innerHeight);
      ps = ps.filter((p) => p.life > 0 && p.y < innerHeight + 40);
      for (const p of ps) {
        p.vy += 0.36; p.vx *= 0.992; p.vy *= 0.992; p.x += p.vx; p.y += p.vy; p.r += p.vr; p.life -= 0.0042;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.globalAlpha = Math.min(1, p.life * 2); ctx.fillStyle = p.c;
        if (p.round) { ctx.beginPath(); ctx.arc(0, 0, p.w / 2, 0, 6.28); ctx.fill(); } else ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
      raf = ps.length ? requestAnimationFrame(tick) : 0;
      if (!ps.length) ctx.clearRect(0, 0, innerWidth, innerHeight);
    };
    const off = onFx((e) => { if (e.t === "confetti" && !reducedMotion()) burst(e.power); });
    return () => { off(); removeEventListener("resize", size); cancelAnimationFrame(raf); };
  }, []);
  return <canvas ref={ref} aria-hidden="true" className="pointer-events-none fixed inset-0 z-[95]" style={{ width: "100%", height: "100%" }} />;
}
