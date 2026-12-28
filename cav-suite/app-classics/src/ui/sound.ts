import { getPrefs } from "./prefs";
// Effetti sonori sintetizzati (nessun file audio da caricare) + vibrazione leggera su telefono.
let ctx: AudioContext | null = null;
const note = (c: AudioContext, f: number, at: number, dur: number, type: OscillatorType = "sine", vol = 0.07) => {
  const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = f;
  g.gain.setValueAtTime(0.0001, c.currentTime + at); g.gain.exponentialRampToValueAtTime(vol, c.currentTime + at + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + at + dur);
  o.connect(g); g.connect(c.destination); o.start(c.currentTime + at); o.stop(c.currentTime + at + dur + 0.05);
};
export function sfx(k: "ok" | "no" | "win" | "tap") {
  const p = getPrefs();
  if (p.haptics && "vibrate" in navigator) navigator.vibrate(k === "no" ? [30, 40, 30] : k === "ok" ? 12 : k === "win" ? [20, 30, 20, 30, 50] : 4);
  if (!p.sound) return;
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx ??= new AC(); if (ctx.state === "suspended") void ctx.resume();
    if (k === "ok") { note(ctx, 660, 0, 0.14); note(ctx, 880, 0.09, 0.2); }
    else if (k === "no") { note(ctx, 220, 0, 0.22, "triangle", 0.09); note(ctx, 165, 0.12, 0.26, "triangle", 0.09); }
    else if (k === "win") [523, 659, 784, 1047].forEach((f, i) => note(ctx!, f, i * 0.11, 0.28));
    else note(ctx, 520, 0, 0.05, "sine", 0.03);
  } catch { /* audio non disponibile */ }
}
