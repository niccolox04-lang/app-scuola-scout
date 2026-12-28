// PIANTA DELL'ATRIO — unica fonte delle misure (metri) per architettura, percorsi e mappa.
// Orientamento: x cresce verso EST, z cresce verso SUD. Chi entra da sud guarda verso -z.
// Disposizione a croce greca come descritta da chi conosce la scuola; le misure sono stimate.

export const H = 4.4; // altezza dei soffitti

/** Braccio sud: ingresso. La bancarella è addossata alla sua parete ovest. */
export const ENTRY = { xw: -3.8, xe: 3.8, zs: 13, door: 3, doorH: 3.3 };

/** Corridoio trasversale: braccio ovest, incrocio e braccio est. */
export const CORRIDOR = { zn: -2.6, zs: 2.6, xw: -26, xe: 26 };

/** Braccio nord: vano scale, profondità limitata. */
export const STAIRS = { xw: -3.8, xe: 3.8, zn: -8.2, height: 7 };

/** Bancarella: rivolta a est, schiena alla parete ovest del braccio sud. */
export const STALL = { x: -2.8, z: 7.5, yaw: Math.PI / 2, scale: 0.85 };

export type Station = 'ingresso' | 'atrio' | 'scale' | 'ovest' | 'est';

export interface Pose {
  x: number;
  z: number;
  /** direzione dello sguardo: 0 = nord, +90° = ovest, -90° = est */
  h: number;
  /** inclinazione: positiva verso l'alto */
  p: number;
}

export const STATIONS: Record<Station, Pose> = {
  ingresso: { x: 0.9, z: 12.4, h: 0.25, p: -0.07 },
  atrio: { x: 0.2, z: 2.0, h: 0, p: 0.03 },
  scale: { x: 0.2, z: -1.4, h: 0, p: 0.06 },
  ovest: { x: -5.6, z: 0.3, h: Math.PI / 2, p: -0.01 },
  est: { x: 5.6, z: 0.3, h: -Math.PI / 2, p: -0.01 },
};

export const STATION_LABELS: { id: Station; label: string }[] = [
  { id: 'ingresso', label: 'Ingresso' },
  { id: 'atrio', label: 'Atrio' },
  { id: 'scale', label: 'Scale' },
  { id: 'ovest', label: 'Corridoio ovest' },
  { id: 'est', label: 'Corridoio est' },
];

interface Rect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

/** Aree calpestabili. L'ordine segue il percorso: ingresso, corridoio, piede delle scale. */
export const WALK: Rect[] = [
  { x0: -0.8, x1: 3.3, z0: 1.9, z1: 12.5 },
  { x0: -25, x1: 25, z0: -2.1, z1: 2.2 },
  { x0: -3.0, x1: 3.0, z0: -2.45, z1: -1.9 },
];

const PORTALS = [
  { x0: -0.8, x1: 3.3, z: 2.05 }, // ingresso <-> corridoio
  { x0: -3.0, x1: 3.0, z: -2.0 }, // corridoio <-> scale
];

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const inside = (r: Rect, x: number, z: number) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;

export const isWalkable = (x: number, z: number) => WALK.some((r) => inside(r, x, z));

/** Punto calpestabile più vicino. */
export function nearestWalkable(x: number, z: number): [number, number] {
  let best: [number, number] = [x, z];
  let dist = Infinity;
  for (const r of WALK) {
    const cx = clamp(x, r.x0, r.x1);
    const cz = clamp(z, r.z0, r.z1);
    const d = (cx - x) ** 2 + (cz - z) ** 2;
    if (d < dist) {
      dist = d;
      best = [cx, cz];
    }
  }
  return best;
}

const areaOf = (x: number, z: number) => {
  const i = WALK.findIndex((r) => inside(r, x, z));
  return i < 0 ? 1 : i;
};

/** Percorso senza attraversare muri: passa dai varchi tra le aree. */
export function route(from: [number, number], to: [number, number]): [number, number][] {
  const a = areaOf(...from);
  const b = areaOf(...to);
  const path: [number, number][] = [];
  // le aree sono in catena: 0 - 1 - 2
  const step = a < b ? 1 : -1;
  for (let i = a; i !== b; i += step) {
    const portal = PORTALS[Math.min(i, i + step)];
    path.push([clamp((from[0] + to[0]) / 2, portal.x0, portal.x1), portal.z]);
  }
  path.push(to);
  return path;
}
