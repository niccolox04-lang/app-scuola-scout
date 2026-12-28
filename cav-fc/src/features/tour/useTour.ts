import { useState } from 'react';

// La guida si apre da sola solo la prima volta su questo dispositivo.
// Se lo storage non è disponibile (navigazione privata restrittiva) non insiste.
export function hasSeenTour(key: string): boolean {
  try { return window.localStorage.getItem(key) === '1'; } catch { return true; }
}

export function useTour(key: string) {
  const [open, setOpen] = useState(() => !hasSeenTour(key));
  return {
    open,
    show: () => setOpen(true),
    close: () => {
      try { window.localStorage.setItem(key, '1'); } catch { /* si richiuderà e basta */ }
      setOpen(false);
    },
  };
}
