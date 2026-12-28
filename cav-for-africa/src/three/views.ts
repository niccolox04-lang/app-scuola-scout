import * as THREE from 'three';
import type { ZoneId } from '../data/products';
import { ENTRY, STALL } from './floorplan';
import { focusOf, type Vec3 } from './layout';

export const STALL_POS: Vec3 = [STALL.x, 0, STALL.z];
export const STALL_YAW = STALL.yaw;
export const STALL_SCALE = STALL.scale;

export function toWorld(local: Vec3): THREE.Vector3 {
  return new THREE.Vector3(...local)
    .multiplyScalar(STALL_SCALE)
    .applyAxisAngle(new THREE.Vector3(0, 1, 0), STALL_YAW)
    .add(new THREE.Vector3(...STALL_POS));
}

export interface View {
  target: THREE.Vector3;
  /** angoli in radianti: azimut nel mondo, elevazione */
  az: number;
  el: number;
  dist: number;
  fov: number;
  azRange: number;
  elMin: number;
  elMax: number;
  /** scorrimento laterale massimo, in metri */
  pan: number;
}

const rad = THREE.MathUtils.degToRad;

interface ZoneView {
  target: Vec3;
  el: number;
  w: number;
  h: number;
  /** larghezza inquadrata sugli schermi verticali */
  pw: number;
}

const OVERVIEW: ZoneView = { target: [0.55, 1.15, 0.3], el: 22, w: 10.6, h: 3.6, pw: 3.9 };

const ZONES: Record<ZoneId, ZoneView> = {
  scaffale: { target: [-0.9, 1.72, -0.9], el: 9, w: 2.4, h: 1.75, pw: 2.0 },
  tavolo: { target: [-0.62, 0.98, 0.95], el: 40, w: 3.75, h: 1.85, pw: 2.0 },
  borse: { target: [2.3, 1.55, -0.55], el: 14, w: 2.3, h: 2.5, pw: 1.9 },
  tessuti: { target: [-3.45, 1.45, -0.4], el: 13, w: 2.3, h: 2.55, pw: 1.9 },
  gioielli: { target: [4.55, 0.76, 0.98], el: 60, w: 2.4, h: 1.9, pw: 2.05 },
};

/** Inquadratura che fa stare w × h nello schermo senza uscire dalla stanza. */
function fit(target: THREE.Vector3, el: number, w: number, h: number, fov: number, aspect: number) {
  const t = Math.tan(rad(fov) / 2);
  const dist = Math.max(h / 2 / t, w / 2 / (t * aspect));
  const max = (ENTRY.xe - 0.2 - target.x) / Math.cos(el);
  if (dist <= max) return { dist, fov };
  // troppo lontano: si allarga l'obiettivo invece di attraversare la parete
  return { dist: max, fov: Math.min(84, (2 * Math.atan(Math.max(h / 2 / max, w / 2 / (max * aspect))) * 180) / Math.PI) };
}

export function computeView(zone: ZoneId | null, product: string | null, aspect: number): View {
  const portrait = aspect < 0.9;
  const fov = portrait ? 62 : 44;
  const base = zone ? ZONES[zone] : OVERVIEW;
  const width = (portrait ? base.pw : base.w) * STALL_SCALE;

  if (product) {
    const focus = focusOf(product);
    if (focus) {
      const size = Math.max(focus.size, 0.16) * STALL_SCALE;
      const el = rad(focus.flat ? 68 : Math.max(10, base.el * 0.7));
      const target = toWorld(focus.center);
      const f = fit(target, el, size * (portrait ? 1.5 : 2.4), size * 2.4, fov, aspect);
      return { target, az: STALL_YAW, el, dist: f.dist + 0.12, fov: f.fov, azRange: rad(38), elMin: rad(4), elMax: rad(78), pan: 0 };
    }
  }

  const target = toWorld(base.target);
  const el = rad(base.el);
  const f = fit(target, el, width, base.h * STALL_SCALE, fov, aspect);
  return {
    target,
    az: STALL_YAW,
    el,
    dist: f.dist,
    fov: f.fov,
    azRange: rad(zone ? 34 : 24),
    elMin: rad(3),
    elMax: rad(zone === 'gioielli' ? 80 : 55),
    pan: (portrait ? Math.max(0, (base.w - base.pw) / 2) + 0.3 : zone ? 0.35 : 0.8) * STALL_SCALE,
  };
}
