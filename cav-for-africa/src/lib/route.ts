import { useCallback, useEffect, useState } from 'react';
import { PRODUCT_BY_ID, type ZoneId } from '../data/products';

export type Scene = 'esterno' | 'atrio' | 'bancarella';
export type Panel = 'regali' | 'raccolta' | 'foto';
/** Punto dell'atrio in cui ci si trova, oppure la vista dall'alto. */
export type At = 'ingresso' | 'atrio' | 'scale' | 'ovest' | 'est' | 'pianta';

export interface Route {
  scene: Scene;
  zone: ZoneId | null;
  product: string | null;
  panel: Panel | null;
  at: At | null;
}

const ZONE_IDS: ZoneId[] = ['scaffale', 'tavolo', 'borse', 'tessuti', 'gioielli'];
const AT_IDS: At[] = ['ingresso', 'atrio', 'scale', 'ovest', 'est', 'pianta'];

function parse(hash: string): Route {
  const q = new URLSearchParams(hash.replace(/^#/, ''));
  const scene = q.get('s');
  const zone = q.get('z') as ZoneId;
  const panel = q.get('v');
  const product = q.get('p');
  const at = q.get('at') as At;
  return {
    at: AT_IDS.includes(at) ? at : null,
    scene: scene === 'atrio' || scene === 'bancarella' ? scene : 'esterno',
    zone: ZONE_IDS.includes(zone) ? zone : null,
    product: product && PRODUCT_BY_ID.has(product) ? product : null,
    panel: panel === 'regali' || panel === 'raccolta' || panel === 'foto' ? panel : null,
  };
}

function serialize(r: Route): string {
  const q = new URLSearchParams();
  if (r.scene !== 'esterno') q.set('s', r.scene);
  if (r.at && r.scene === 'atrio') q.set('at', r.at);
  if (r.zone) q.set('z', r.zone);
  if (r.panel) q.set('v', r.panel);
  if (r.product) q.set('p', r.product);
  return `#${q.toString()}`;
}

/** Lo stato di navigazione vive nell'indirizzo: il tasto "indietro" del telefono funziona. */
export function useRoute() {
  const [route, setRoute] = useState(() => parse(window.location.hash));

  useEffect(() => {
    const sync = () => setRoute(parse(window.location.hash));
    window.addEventListener('hashchange', sync);
    window.addEventListener('popstate', sync);
    return () => {
      window.removeEventListener('hashchange', sync);
      window.removeEventListener('popstate', sync);
    };
  }, []);

  const go = useCallback((patch: Partial<Route>, replace = false) => {
    const next = { ...parse(window.location.hash), ...patch };
    const hash = serialize(next);
    if (replace) window.history.replaceState(null, '', hash);
    else if (hash !== window.location.hash) window.history.pushState(null, '', hash);
    setRoute(next);
  }, []);

  return [route, go] as const;
}
