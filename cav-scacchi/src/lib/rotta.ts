// Navigazione minima con la History API.
import { useSyncExternalStore } from 'react';

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
addEventListener('popstate', emit);
let guard: (() => boolean) | null = null;
/** Chiede conferma prima di lasciare una pagina con qualcosa in corso. */
export const setLeaveGuard = (g: (() => boolean) | null) => { guard = g; };

export function go(path: string, replace = false) {
  if (guard && !guard()) return;
  guard = null;
  if (path === location.pathname + location.search) return;
  history[replace ? 'replaceState' : 'pushState'](null, '', path);
  scrollTo(0, 0);
  emit();
}
export const usePath = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => location.pathname + location.search);
export const query = () => new URLSearchParams(location.search);
