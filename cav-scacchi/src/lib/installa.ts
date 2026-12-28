// L'app si può aggiungere alla schermata Home e aprire a tutto schermo.
import { useSyncExternalStore } from 'react';

interface Invito extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }
let invito: Invito | null = null; const ls = new Set<() => void>(); const dillo = () => ls.forEach((l) => l());
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); invito = e as Invito; dillo(); });
addEventListener('appinstalled', () => { invito = null; dillo(); });

export const installata = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
/** iPhone e iPad: niente invito automatico, bisogna passare dal menu Condividi. */
export const suApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const useInvito = () => useSyncExternalStore((l) => { ls.add(l); return () => ls.delete(l); }, () => invito);
export async function installa() { const i = invito; if (!i) return; invito = null; await i.prompt(); await i.userChoice; dillo(); }

/** Avvio rapido e pagina disponibile anche con poca rete. Solo sul sito pubblicato. */
export function avviaServizio() {
  if (import.meta.env.PROD && import.meta.env.VITE_LOCALE !== '1' && 'serviceWorker' in navigator) addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}); });
}
/** Dopo un aggiornamento del sito i vecchi file non ci sono più: si ricarica una volta sola. */
addEventListener('vite:preloadError', (e) => {
  const k = 'cav-scacchi-ricarica'; let t = 0; try { t = Number(sessionStorage.getItem(k)); } catch { return; }
  if (Date.now() - t < 20_000) return;
  e.preventDefault(); sessionStorage.setItem(k, String(Date.now())); location.reload();
});
