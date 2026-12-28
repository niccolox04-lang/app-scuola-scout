import { useSyncExternalStore } from "react";
// Contatore globale delle operazioni in corso (chiamate AI, ecc.): alimenta la barra di caricamento.
let n = 0; const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
export const loading = { start() { n++; emit(); }, end() { n = Math.max(0, n - 1); emit(); } };
export const useLoading = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => n);
