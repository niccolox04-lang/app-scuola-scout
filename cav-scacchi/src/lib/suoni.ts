// Suoni generati dal browser: nessun file da scaricare.
import { getPrefs } from './preferenze.ts';

let ctx: AudioContext | null = null;
function tone(f: number, t: number, d: number, v = 0.12, type: OscillatorType = 'triangle') {
  if (!ctx) return;
  const o = ctx.createOscillator(), g = ctx.createGain(), s = ctx.currentTime + t;
  o.type = type; o.frequency.value = f;
  g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(v, s + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, s + d);
  o.connect(g).connect(ctx.destination); o.start(s); o.stop(s + d + 0.02);
}
function wood(t: number, f: number, v: number) {
  if (!ctx) return;
  const n = Math.floor(ctx.sampleRate * 0.05), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (n * 0.13));
  const s = ctx.createBufferSource(), p = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = b; p.type = 'bandpass'; p.frequency.value = f; p.Q.value = 1.4; g.gain.value = v;
  s.connect(p).connect(g).connect(ctx.destination); s.start(ctx.currentTime + t);
  tone(f / 5, t, 0.07, v * 0.25, 'sine');
}
const S = {
  mossa: () => wood(0, 1100, 0.9), cattura: () => { wood(0, 1500, 1); wood(0.045, 850, 0.9); }, scacco: () => { wood(0, 1200, 0.9); tone(740, 0.05, 0.18, 0.07); },
  giusto: () => { tone(659, 0, 0.14); tone(988, 0.09, 0.24); }, sbagliato: () => { tone(233, 0, 0.2, 0.12); tone(196, 0.1, 0.28, 0.1); },
  stella: () => tone(1175, 0, 0.16, 0.09), vittoria: () => [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.1, 0.36, 0.11)),
  sconfitta: () => [392, 349, 294].forEach((f, i) => tone(f, i * 0.16, 0.36, 0.09)), inizio: () => { tone(523, 0, 0.16); tone(784, 0.12, 0.28); }, tempo: () => tone(880, 0, 0.09, 0.08, 'square'),
};
export function suona(k: keyof typeof S) {
  if (!getPrefs().suoni) return;
  try { ctx ??= new AudioContext(); if (ctx.state === 'suspended') void ctx.resume(); S[k](); } catch { /* audio non disponibile */ }
}
export const suonaMossa = (san: string) => suona(/[+#]/.test(san) ? 'scacco' : san.includes('x') ? 'cattura' : 'mossa');
