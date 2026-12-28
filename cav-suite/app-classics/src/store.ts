import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
export type Lang = "grc" | "lat";
export type Analysis = { translation: string; notes?: string; words: { form: string; lemma?: string; translation?: string; pos?: string; morph?: string; function?: string; alternatives?: string[] }[]; guide?: { q: string; hint: string; answer: string }[] };
export type Saved = { id: string; lang: Lang; text: string; analysis?: Analysis; userTr?: string; score?: number; at: number };
export type Profile = { schoolYear: string; done: string; weak: string; goals: string; dailyGoal: number };
export type ExamRec = { id: string; lang: Lang; kind: string; grade: number; total: number; at: number; review: string[] };
export type EtyRec = { lemma: string; origin: string; roots: { form: string; gloss: string }[]; certainty: "certa" | "probabile" | "discussa"; italian: string[]; note?: string; verified?: boolean };
export type MemSent = { o: string; t: string; k?: string[]; ease?: number; interval?: number; due?: number; reps?: number; lapses?: number };
export type MemSet = { id: string; title: string; lang: Lang; created: number; due?: string; sents: MemSent[] };
export type Ctx = { lang: Lang; title: string; text: string };
export type BotMsg = { role: "user" | "assistant"; content: string; src?: string[] };
export type State = { lang: Lang; theme: "light" | "dark"; xp: Record<Lang, number>; errors: { id: string; cat: string; note: string; at: number }[]; done: Record<string, { correct: number; total: number; at: number }>; library: Saved[]; vocab: { lang: Lang; lemma: string; tr: string; at: number; ease?: number; interval?: number; due?: number; reps?: number }[]; draft?: { lang: Lang; text: string } | null; profile?: Profile; focus?: Record<string, number>; mem?: MemSet[]; rate?: { done?: boolean; snooze?: number }; ety?: Record<string, EtyRec>; gen?: Record<string, import("./content/types").Lesson>; ctx?: Ctx | null; botDraft?: { bot: "gramm" | "lett"; text: string } | null; chats?: { gramm?: BotMsg[]; lett?: BotMsg[] }; updatedAt?: number; exams?: ExamRec[]; streak?: number; lastDay?: string; xpLog?: Record<string, number> };
const KEY = "cav-classics:v1";
const init: State = { lang: "lat", theme: "dark", xp: { grc: 0, lat: 0 }, errors: [], done: {}, library: [], vocab: [] };
export function useStore() {
  const [s, setS] = useState<State>(() => { try { return { ...init, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch { return init; } });
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage bloccato */ } document.documentElement.classList.toggle("dark", s.theme === "dark"); }, [s]);
  // ogni modifica reale aggiorna updatedAt (usato dalla sincronizzazione); setS grezzo = sostituzione senza timbro
  const set: Dispatch<SetStateAction<State>> = (a) => setS((p) => ({ ...(typeof a === "function" ? (a as (p: State) => State)(p) : a), updatedAt: Date.now() }));
  return [s, set, setS] as const;
}
// Stato vuoto per un account appena creato (nessun dato dell'utente precedente sul dispositivo).
export const freshState = (): State => ({ ...init, updatedAt: Date.now() });
export const rank = (xp: number) => { const r = ["Tirocinante", "Discipulus", "Studiosus", "Grammaticus", "Philologus", "Magister"], t = [0, 100, 300, 700, 1500, 3000]; let i = 0; t.forEach((v, k) => { if (xp >= v) i = k; }); return { name: r[i], next: t[i + 1] ?? null, from: t[i] }; };

export const addWord = (setS: Dispatch<SetStateAction<State>>, lang: Lang, lemma: string, tr: string) => setS((p) => p.vocab.some((v) => v.lang === lang && v.lemma === lemma) ? p : { ...p, vocab: [...p.vocab, { lang, lemma, tr, at: Date.now() }] });

export const today = () => new Date().toLocaleDateString("sv");
// XP e streak avanzano solo con un guadagno reale (gain > 0).
export function award(p: State, lang: Lang, gain: number): Partial<State> {
  const d = today(), out: Partial<State> = { xp: { ...p.xp, [lang]: p.xp[lang] + gain } };
  if (gain > 0) { const y = new Date(Date.now() - 86400000).toLocaleDateString("sv"); out.streak = p.lastDay === d ? p.streak ?? 1 : p.lastDay === y ? (p.streak ?? 0) + 1 : 1; out.lastDay = d; out.xpLog = { ...p.xpLog, [d]: (p.xpLog?.[d] ?? 0) + gain }; }
  return out;
}

// Collegamenti tra sezioni: apre un chatbot (con una domanda gia' pronta, opzionale) e imposta il documento attivo.
export const openBot = (setS: Dispatch<SetStateAction<State>>, bot: "gramm" | "lett", text = "") => setS((p) => ({ ...p, botDraft: { bot, text } }));
export const setCtx = (setS: Dispatch<SetStateAction<State>>, c: Ctx | null) => setS((p) => ({ ...p, ctx: c }));
