// Timer Pomodoro + suoni per la concentrazione. Suoni GENERATI nel browser (nessun file, nessuna licenza, nessun servizio esterno) oppure un tuo file locale.
import { useSyncExternalStore } from "react";
export type Mode = "work" | "short" | "long";
export type St = { open: boolean; mode: Mode; running: boolean; endAt: number; left: number; cycles: number; work: number; short: number; long: number; music: string; vol: number };
let st: St = { open: false, mode: "work", running: false, endAt: 0, left: 25 * 60e3, cycles: 0, work: 25, short: 5, long: 15, music: "off", vol: 0.5 };
const subs = new Set<() => void>(); let onDone: (min: number) => void = () => {}, iv = 0, baseTitle = "";
const set = (p: Partial<St>) => { st = { ...st, ...p }; subs.forEach((f) => f()); };
export const useFocus = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => st);
export const setOnDone = (f: (min: number) => void) => { onDone = f; };
export const fmt = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`; };
export const LABEL: Record<Mode, string> = { work: "Concentrazione", short: "Pausa breve", long: "Pausa lunga" };
const len = (m: Mode) => (m === "work" ? st.work : m === "short" ? st.short : st.long) * 60e3;

// ── audio
let ctx: AudioContext | null = null, stopper: (() => void) | null = null, master: GainNode | null = null, fileEl: HTMLAudioElement | null = null;
const ac = () => (ctx ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)());
function noise(c: AudioContext, kind: "white" | "pink" | "brown") {
  const n = c.sampleRate * 4, b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
  for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1;
    if (kind === "white") d[i] = w * 0.5;
    else if (kind === "pink") { b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852; b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898; d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926; }
    else { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } }
  const s = c.createBufferSource(); s.buffer = b; s.loop = true; return s;
}
export const SOUNDS: [string, string][] = [["off", "Nessuno"], ["pioggia", "Pioggia"], ["onde", "Onde"], ["rosa", "Rumore rosa"], ["marrone", "Rumore marrone"], ["drone", "Drone ambient"], ["file", "Un mio file…"]];
function stopMusic() { stopper?.(); stopper = null; if (fileEl) { fileEl.pause(); URL.revokeObjectURL(fileEl.src); fileEl = null; } }
function startMusic(kind: string) {
  stopMusic(); if (kind === "off" || kind === "file") return;
  const c = ac(); void c.resume(); master = c.createGain(); master.gain.value = st.vol; master.connect(c.destination);
  const nodes: AudioScheduledSourceNode[] = [];
  if (kind === "drone") { const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 500; lp.connect(master);
    [110, 164.8, 220.4, 330].forEach((f, i) => { const o = c.createOscillator(), g = c.createGain(); o.type = "sine"; o.frequency.value = f; g.gain.value = 0.16 / (i + 1); o.connect(g); g.connect(lp); o.start(); nodes.push(o); }); }
  else { const src = noise(c, kind === "marrone" || kind === "onde" ? "brown" : kind === "pioggia" ? "pink" : "pink"), g = c.createGain(); g.gain.value = kind === "marrone" ? 0.9 : 0.7; let tail: AudioNode = src;
    if (kind === "pioggia") { const hp = c.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 900; src.connect(hp); tail = hp; }
    tail.connect(g); g.connect(master); src.start(); nodes.push(src);
    if (kind === "onde") { const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 0.11; lg.gain.value = 0.45; lfo.connect(lg); lg.connect(g.gain); lfo.start(); nodes.push(lfo); } }
  stopper = () => { nodes.forEach((n) => { try { n.stop(); } catch { /* */ } }); master?.disconnect(); };
}
function chime() { try { const c = ac(); void c.resume(); [660, 880, 1100].forEach((f, i) => { const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + i * 0.22; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5); o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + 0.55); }); } catch { /* audio non disponibile */ } }

function tick() {
  if (!st.running) return; const left = st.endAt - Date.now();
  if (left <= 0) finish(); else { set({ left }); document.title = `${fmt(left)} · ${LABEL[st.mode]} — CAV Classics`; }
}
function finish() {
  chime(); let cycles = st.cycles, next: Mode;
  if (st.mode === "work") { cycles++; onDone(st.work); next = cycles % 4 === 0 ? "long" : "short"; } else next = "work";
  document.title = baseTitle || document.title; set({ mode: next, cycles, running: false, left: len(next), endAt: 0 });
}
export const focus = {
  open: (open: boolean) => set({ open }),
  toggle() { if (st.running) { document.title = baseTitle || document.title; set({ running: false, left: Math.max(0, st.endAt - Date.now()) }); } else { baseTitle = baseTitle || document.title; set({ running: true, endAt: Date.now() + st.left }); if (!iv) iv = window.setInterval(tick, 500); if (st.music !== "off") focus.music(st.music); } },
  reset() { document.title = baseTitle || document.title; set({ running: false, left: len(st.mode), endAt: 0 }); },
  mode(m: Mode) { set({ mode: m, running: false, left: len(m), endAt: 0 }); },
  setLen(k: "work" | "short" | "long", min: number) { set({ [k]: min } as Partial<St>); if (!st.running && st.mode === k) set({ left: min * 60e3 }); },
  music(kind: string) { set({ music: kind }); startMusic(kind); },
  playFile(f: File) { stopMusic(); set({ music: "file" }); fileEl = new Audio(URL.createObjectURL(f)); fileEl.loop = true; fileEl.volume = st.vol; void fileEl.play().catch(() => {}); },
  vol(v: number) { set({ vol: v }); if (master) master.gain.value = v; if (fileEl) fileEl.volume = v; },
  stopAll() { stopMusic(); set({ music: "off" }); },
};
