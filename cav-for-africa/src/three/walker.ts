// Il visitatore: posizione, sguardo e percorso in corso.
// Stato fuori da React, aggiornato a ogni fotogramma dalla camera e letto dalla mappa.
import { isWalkable, nearestWalkable, route, STATIONS, type Pose, type Station } from './floorplan';

export const EYE = 1.62;

export const walker = {
  x: STATIONS.ingresso.x,
  z: STATIONS.ingresso.z,
  h: STATIONS.ingresso.h,
  p: STATIONS.ingresso.p,
  /** punti ancora da raggiungere */
  path: [] as [number, number][],
  /** sguardo da assumere all'arrivo */
  face: null as { h: number; p: number } | null,
  speed: 4,
  /** comandi tenuti premuti (tastiera o pulsanti) */
  drive: { move: 0, turn: 0 },
  /** 0 = porte chiuse, 1 = aperte */
  door: 1,
};

export function place(pose: Pose) {
  walker.x = pose.x;
  walker.z = pose.z;
  walker.h = pose.h;
  walker.p = pose.p;
  walker.path = [];
  walker.face = null;
}

export function walkTo(x: number, z: number, face: { h: number; p: number } | null = null) {
  const target = isWalkable(x, z) ? ([x, z] as [number, number]) : nearestWalkable(x, z);
  walker.path = route([walker.x, walker.z], target);
  walker.face = face;
  let length = 0;
  let prev: [number, number] = [walker.x, walker.z];
  for (const p of walker.path) {
    length += Math.hypot(p[0] - prev[0], p[1] - prev[1]);
    prev = p;
  }
  // Anche le distanze lunghe si coprono in pochi secondi.
  walker.speed = Math.max(3, length / 2.4);
}

export function walkToStation(id: Station) {
  const s = STATIONS[id];
  walkTo(s.x, s.z, { h: s.h, p: s.p });
}

/** Ingresso cinematografico: si parte fuori dal portone, a porte chiuse. */
export function arriveFromOutside() {
  place({ x: 0, z: 17, h: 0, p: 0.02 });
  walker.door = 0;
  const s = STATIONS.ingresso;
  walker.path = [
    [0, 12.4],
    [s.x, s.z],
  ];
  walker.face = { h: s.h, p: s.p };
  walker.speed = 2;
}

/** Il visitatore ha toccato la visuale: smette di orientarsi da solo. */
export function freeLook() {
  walker.face = null;
}

const angleTo = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

export function stepWalker(dt: number, instant: boolean) {
  const w = walker;
  const { move, turn } = w.drive;

  if (move || turn) {
    w.path = [];
    w.face = null;
    w.h += turn * dt * 1.9;
    if (move) {
      const d = move * dt * 3;
      const nx = w.x - Math.sin(w.h) * d;
      const nz = w.z - Math.cos(w.h) * d;
      // Contro un muro si scivola lungo il lato libero.
      if (isWalkable(nx, nz)) {
        w.x = nx;
        w.z = nz;
      } else if (isWalkable(nx, w.z)) w.x = nx;
      else if (isWalkable(w.x, nz)) w.z = nz;
    }
    return;
  }

  let budget = instant ? Infinity : w.speed * dt;
  while (w.path.length && budget > 0) {
    const [tx, tz] = w.path[0];
    const d = Math.hypot(tx - w.x, tz - w.z);
    if (d <= budget) {
      w.x = tx;
      w.z = tz;
      budget -= d;
      w.path.shift();
    } else {
      w.x += ((tx - w.x) / d) * budget;
      w.z += ((tz - w.z) / d) * budget;
      budget = 0;
    }
  }

  if (!w.face) return;
  const k = instant ? 1 : 1 - Math.exp(-3.2 * dt);
  let goal = w.face.h;
  const last = w.path[w.path.length - 1];
  // Finché la meta è lontana si guarda dove si cammina.
  if (last && Math.hypot(last[0] - w.x, last[1] - w.z) > 5) {
    const [tx, tz] = w.path[0];
    goal = Math.atan2(-(tx - w.x), -(tz - w.z));
  }
  w.h += angleTo(w.h, goal) * k;
  w.p += (w.face.p - w.p) * k;
  if (!w.path.length && Math.abs(angleTo(w.h, w.face.h)) < 0.005) w.face = null;
}
