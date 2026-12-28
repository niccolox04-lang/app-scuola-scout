import { useSyncExternalStore } from "react";
// Preferenze dell'interfaccia (suoni, vibrazione, animazioni, dimensione testo): salvate nel browser.
export type Prefs = { sound: boolean; haptics: boolean; reduce: boolean; size: 0 | 1 | 2; popups: boolean; aurora: boolean; compact: boolean; hide: string[]; order: string[] };
export const HOME_BLOCKS = ["langs", "review", "extras", "bots", "week", "quote", "word"] as const;
export function homeOrder(o?: string[]) { const base = (o ?? []).filter((k) => (HOME_BLOCKS as readonly string[]).includes(k)); return [...new Set([...base, ...HOME_BLOCKS])]; }
const KEY = "cav-classics:prefs", DEF: Prefs = { sound: false, haptics: true, reduce: false, size: 1, popups: true, aurora: true, compact: false, hide: [], order: [...HOME_BLOCKS] };
let cur: Prefs = (() => { try { return { ...DEF, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch { return DEF; } })();
const subs = new Set<() => void>();
const apply = () => { const r = document.documentElement; r.style.fontSize = ["14px", "15px", "17px"][cur.size]; r.classList.toggle("reduce-motion", cur.reduce); r.classList.toggle("no-aurora", !cur.aurora); r.classList.toggle("compact", cur.compact); };
export const getPrefs = () => cur;
export function setPrefs(p: Partial<Prefs>) { cur = { ...cur, ...p }; try { localStorage.setItem(KEY, JSON.stringify(cur)); } catch { /* storage bloccato */ } apply(); subs.forEach((f) => f()); }
export const usePrefs = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, getPrefs);
apply();
