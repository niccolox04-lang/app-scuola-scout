// Preferenze del dispositivo: non contengono dati personali.
import { useSyncExternalStore } from 'react';

export interface Prefs { tema: 'auto' | 'chiaro' | 'scuro'; suoni: boolean; scacchiera: 'indaco' | 'legno' | 'bosco' | 'carta'; mosse: boolean; coordinate: boolean }
const BASE: Prefs = { tema: 'auto', suoni: true, scacchiera: 'indaco', mosse: true, coordinate: true };
const KEY = 'cav-scacchi-preferenze';
let prefs: Prefs = BASE;
try { prefs = { ...BASE, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { /* spazio non disponibile */ }
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyPrefs());
const ls = new Set<() => void>();
export const getPrefs = () => prefs;
export function applyPrefs() {
  const r = document.documentElement;
  if (prefs.tema === 'auto') r.removeAttribute('data-tema'); else r.dataset.tema = prefs.tema;
  r.dataset.scacchiera = prefs.scacchiera;
  // la barra del telefono prende il colore della pagina
  const scuro = prefs.tema === 'scuro' || (prefs.tema === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', scuro ? '#130e30' : '#f3f0ff');
}
export function setPrefs(p: Partial<Prefs>) {
  prefs = { ...prefs, ...p };
  try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* spazio non disponibile */ }
  applyPrefs(); ls.forEach((l) => l());
}
export const usePrefs = () => useSyncExternalStore((l) => { ls.add(l); return () => ls.delete(l); }, getPrefs);
