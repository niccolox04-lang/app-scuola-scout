import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { ZoneId } from '../data/products';
import type { At, Scene } from '../lib/route';
import { reducedMotion } from '../lib/device';
import { STATIONS, type Station } from './floorplan';
import { computeView, STALL_YAW } from './views';
import { arriveFromOutside, EYE, freeLook, place, stepWalker, walker, walkToStation } from './walker';

export interface RigControls {
  zoom: (factor: number) => void;
  reset: () => void;
  walk: (station: Station) => void;
  /** movimento tenuto premuto: avanti/indietro e rotazione */
  drive: (move: number, turn: number) => void;
}

interface Props {
  scene: Scene;
  zone: ZoneId | null;
  product: string | null;
  at: At | null;
  /** true quando l'utente ha appena varcato l'ingresso */
  arriving: boolean;
  controls: React.RefObject<RigControls | null>;
}

const clamp = THREE.MathUtils.clamp;
const KEYS: Record<string, [number, number]> = {
  KeyW: [1, 0],
  ArrowUp: [1, 0],
  KeyS: [-1, 0],
  ArrowDown: [-1, 0],
  KeyA: [0, 1],
  ArrowLeft: [0, 1],
  KeyD: [0, -1],
  ArrowRight: [0, -1],
};

export default function CameraRig({ scene, zone, product, at, arriving, controls }: Props) {
  const { camera, gl, size } = useThree();
  const mode = scene === 'bancarella' ? 'stall' : at === 'pianta' ? 'plan' : 'walk';
  const view = useMemo(() => computeView(zone, product, size.width / size.height), [zone, product, size.width, size.height]);

  // Scostamenti decisi dall'utente rispetto all'inquadratura di base.
  const user = useRef({ az: 0, el: 0, zoom: 1, pan: 0 });
  const now = useRef<{ pos: THREE.Vector3; target: THREE.Vector3; fov: number; ox: number; oy: number } | null>(null);
  const since = useRef(0);
  const live = useRef({ mode, view });
  live.current = { mode, view };
  const mounted = useRef(false);

  // Dove si trova il visitatore quando la scena compare.
  useEffect(() => {
    if (arriving && !reducedMotion()) arriveFromOutside();
    else {
      walker.door = 1;
      if (at && at !== 'pianta') place(STATIONS[at]);
    }
    // solo alla prima comparsa
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (mounted.current && at && at !== 'pianta') walkToStation(at);
    mounted.current = true;
  }, [at]);

  useEffect(() => {
    user.current = { az: 0, el: 0, zoom: 1, pan: 0 };
    since.current = 0;
    walker.drive = { move: 0, turn: 0 };
  }, [mode, zone, product]);

  useEffect(() => {
    controls.current = {
      zoom: (f) => (user.current.zoom = clamp(user.current.zoom * f, 0.55, 1.35)),
      reset: () => (user.current = { az: 0, el: 0, zoom: 1, pan: 0 }),
      walk: walkToStation,
      drive: (move, turn) => (walker.drive = { move, turn }),
    };
    return () => {
      controls.current = null;
      walker.drive = { move: 0, turn: 0 };
    };
  }, [controls]);

  useEffect(() => {
    const el = gl.domElement;
    const pointers = new Map<number, { x: number; y: number }>();
    let pinch = 0;

    const move = (dx: number, dy: number, pan: boolean) => {
      const { mode: m, view: v } = live.current;
      const u = user.current;
      if (m === 'walk') {
        freeLook();
        walker.h += (dx / el.clientWidth) * 2.8;
        walker.p = clamp(walker.p + (dy / el.clientHeight) * 1.5, -0.6, 0.65);
        return;
      }
      if (m === 'plan') {
        u.pan = clamp(u.pan - (dx / el.clientWidth) * 34, -18, 18);
        return;
      }
      const portrait = el.clientWidth / el.clientHeight < 0.9;
      // Sul telefono, nella visuale d'insieme, lo swipe orizzontale scorre lungo la bancarella.
      if (pan || (portrait && v.pan > 0.55)) {
        u.pan = clamp(u.pan - (dx / el.clientWidth) * v.dist * 0.75, -v.pan, v.pan);
      } else {
        u.az = clamp(u.az - (dx / el.clientWidth) * 2.2, -v.azRange, v.azRange);
      }
      u.el = clamp(u.el + (dy / el.clientHeight) * 1.6, v.elMin - v.el, v.elMax - v.el);
    };

    const down = (e: PointerEvent) => {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinch = Math.hypot(a.x - b.x, a.y - b.y);
      }
    };
    const moveHandler = (e: PointerEvent) => {
      const prev = pointers.get(e.pointerId);
      if (!prev) return;
      const next = { x: e.clientX, y: e.clientY };
      pointers.set(e.pointerId, next);
      const dx = next.x - prev.x;
      const dy = next.y - prev.y;
      if (pointers.size === 1) {
        move(dx, dy, e.shiftKey || (e.buttons & 2) !== 0);
      } else if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch > 0 && d > 0) controls.current?.zoom(pinch / d);
        pinch = d;
        move(dx / 2, dy / 2, true);
      }
    };
    const up = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      pinch = 0;
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      controls.current?.zoom(Math.exp(e.deltaY * 0.0011));
    };
    const menu = (e: Event) => e.preventDefault();

    const held = new Set<string>();
    const applyKeys = () => {
      let m = 0;
      let t = 0;
      for (const code of held) {
        m += KEYS[code][0];
        t += KEYS[code][1];
      }
      walker.drive = { move: clamp(m, -1, 1), turn: clamp(t, -1, 1) };
    };
    const keyDown = (e: KeyboardEvent) => {
      if (!KEYS[e.code] || live.current.mode !== 'walk' || e.ctrlKey || e.metaKey || e.altKey) return;
      // con una scheda o un pannello aperto le frecce servono a loro
      if (document.querySelector('.sheet, .panel')) return;
      e.preventDefault();
      held.add(e.code);
      applyKeys();
    };
    const keyUp = (e: KeyboardEvent) => {
      if (held.delete(e.code)) applyKeys();
    };
    const blur = () => {
      held.clear();
      applyKeys();
    };

    el.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', moveHandler);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    el.addEventListener('wheel', wheel, { passive: false });
    el.addEventListener('contextmenu', menu);
    window.addEventListener('keydown', keyDown);
    window.addEventListener('keyup', keyUp);
    window.addEventListener('blur', blur);
    return () => {
      el.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', moveHandler);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      el.removeEventListener('wheel', wheel);
      el.removeEventListener('contextmenu', menu);
      window.removeEventListener('keydown', keyDown);
      window.removeEventListener('keyup', keyUp);
      window.removeEventListener('blur', blur);
    };
  }, [gl, controls]);

  const goalPos = useMemo(() => new THREE.Vector3(), []);
  const goalTarget = useMemo(() => new THREE.Vector3(), []);

  useFrame((state, delta) => {
    const { mode: m, view: v } = live.current;
    const u = user.current;
    const cam = camera as THREE.PerspectiveCamera;
    const still = reducedMotion();
    // Il limite alto evita che su dispositivi lenti gli spostamenti durino all'infinito.
    const dt = Math.min(delta, 0.25);
    const t = state.clock.elapsedTime;
    const portrait = size.width < size.height;
    let fov: number;
    let ox = 0;
    let oy = 0;

    stepWalker(dt, still);

    if (m === 'walk') {
      const h = walker.h + (still ? 0 : state.pointer.x * -0.025);
      const p = walker.p + (still ? 0 : state.pointer.y * 0.012 + Math.sin(t * 0.7) * 0.002);
      const bob = !still && walker.path.length ? Math.sin(t * 9) * 0.012 : 0;
      goalPos.set(walker.x, EYE + bob, walker.z);
      goalTarget.set(walker.x - Math.sin(h) * Math.cos(p), EYE + bob + Math.sin(p), walker.z - Math.cos(h) * Math.cos(p));
      fov = (portrait ? 72 : 56) * clamp(u.zoom, 0.6, 1.15);
      if (portrait) oy = size.height * 0.03;
    } else if (m === 'plan') {
      const aspect = size.width / size.height;
      const tan = Math.tan(THREE.MathUtils.degToRad(15));
      const halfW = portrait ? 11 : 28;
      const height = Math.max(14 / tan, halfW / (tan * aspect)) * u.zoom;
      const cx = portrait ? u.pan : u.pan * 0.3;
      goalTarget.set(cx, 0, 2.4);
      goalPos.set(cx, height, 2.4 + height * 0.02);
      fov = 30;
    } else {
      // Con la scheda aperta l'oggetto si sposta nella parte libera dello schermo.
      ox = product && !portrait ? size.width * 0.17 : 0;
      // Nella bancarella l'inquadratura sale sopra la barra dei comandi.
      if (product) oy = portrait ? size.height * 0.23 : 0;
      else oy = portrait ? 0 : size.height * (zone ? 0.085 : 0.03);
      goalTarget.copy(v.target);
      goalTarget.x += Math.cos(STALL_YAW) * u.pan;
      goalTarget.z += -Math.sin(STALL_YAW) * u.pan;
      // Leggerissimo respiro della camera e parallasse con il mouse.
      const sway = still || product ? 0 : 0.008;
      const az = v.az + u.az + Math.sin(t * 0.31) * sway + (still ? 0 : state.pointer.x * -0.02);
      const el = v.el + u.el + Math.sin(t * 0.23) * sway * 0.5 + (still ? 0 : state.pointer.y * -0.01);
      const dist = v.dist * u.zoom;
      goalPos.set(
        goalTarget.x + dist * Math.cos(el) * Math.sin(az),
        goalTarget.y + dist * Math.sin(el),
        goalTarget.z + dist * Math.cos(el) * Math.cos(az),
      );
      fov = v.fov;
    }

    const c = (now.current ??= { pos: goalPos.clone(), target: goalTarget.clone(), fov, ox, oy });
    since.current += dt;
    // Dopo un cambio di visuale il movimento parte morbido; a piedi poi segue da vicino.
    const settle = Math.min(1, since.current / 1.3);
    const speed = still ? 60 : m === 'walk' ? 3.5 + 14 * settle * settle : m === 'plan' ? 2.6 : 3.6;
    const k = 1 - Math.exp(-speed * dt);
    c.pos.lerp(goalPos, k);
    c.target.lerp(goalTarget, k);
    c.fov += (fov - c.fov) * k;
    c.ox += (ox - c.ox) * k;
    c.oy += (oy - c.oy) * k;

    cam.position.copy(c.pos);
    cam.lookAt(c.target);
    cam.fov = c.fov;
    if (Math.abs(c.ox) > 0.5 || Math.abs(c.oy) > 0.5) {
      cam.setViewOffset(size.width, size.height, c.ox, c.oy, size.width, size.height);
    } else if (cam.view?.enabled) {
      cam.clearViewOffset();
    }
    cam.updateProjectionMatrix();

    const fog = state.scene.fog as THREE.Fog | null;
    if (fog) {
      fog.near = m === 'plan' ? 300 : 17;
      fog.far = m === 'plan' ? 400 : 58;
    }
  });

  return null;
}
