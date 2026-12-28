// Ricostruzione dell'atrio su pianta a croce greca (misure in floorplan.ts).
// Stendardo, roll-up, bacheche e targa vengono dalle fotografie; porte, finestre, rampe
// e proporzioni sono una ricostruzione plausibile, non un rilievo.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { Html, useTexture } from '@react-three/drei';
import * as THREE from 'three';
import { sceneUrl } from '../lib/assets';
import { reducedMotion } from '../lib/device';
import { Builder } from './builder';
import { CORRIDOR as C, ENTRY as E, H, STAIRS as S, STALL } from './floorplan';
import {
  floorTexture,
  occlusionTexture,
  plasterTexture,
  seeded,
  shadowTexture,
  skyTexture,
  sunPatchTexture,
  woodTexture,
} from './textures';
import { walker, walkTo } from './walker';

const DADO = 1.45;

type Facing = 'n' | 's' | 'e' | 'w';
/** verso della normale lungo l'asse perpendicolare alla parete */
const SIGN: Record<Facing, number> = { n: -1, s: 1, e: 1, w: -1 };

/** Parete con zoccolo nero, fascia gialla, cornice e ombra a pavimento. */
function wall(b: Builder, facing: Facing, at: number, from: number, to: number, opts: { dado?: boolean; h?: number; y0?: number } = {}) {
  const { dado = true, h = H, y0 = 0 } = opts;
  const alongX = facing === 'n' || facing === 's';
  const s = SIGN[facing];
  const mid = (from + to) / 2;
  const len = to - from;
  const center = (y: number, off: number): [number, number, number] => (alongX ? [mid, y, at + s * off] : [at + s * off, y, mid]);
  // una fascia sporgente di spessore t tra y e y+hh
  const band = (mat: string, y: number, hh: number, t: number) => {
    if (alongX) b.box(mat, from, to, y, y + hh, at, at + s * t);
    else b.box(mat, at, at + s * t, y, y + hh, from, to);
  };

  b.plane('wall', center((y0 + h) / 2, 0), len, h - y0, facing);
  band('cornice', h - 0.16, 0.16, 0.09);
  band('cornice', h - 0.24, 0.035, 0.045);
  if (dado) {
    b.plane('dado', center((y0 + DADO) / 2, 0.008), len, DADO - y0, facing);
    band('line', y0 + DADO, 0.035, 0.022);
  }
  band('skirting', y0, 0.15, 0.028);
  // ombra dove la parete incontra il pavimento
  const ao = new THREE.PlaneGeometry(len, 0.55);
  ao.rotateX(-Math.PI / 2);
  if (facing === 's') ao.rotateY(Math.PI);
  if (facing === 'e') ao.rotateY(-Math.PI / 2);
  if (facing === 'w') ao.rotateY(Math.PI / 2);
  ao.translate(...center(y0 + 0.004, 0.3));
  b.add('uv:ao', ao);
}

/** Lesena scanalata gialla, come quelle dietro la bancarella. */
function pilaster(b: Builder, facing: Facing, at: number, pos: number, width: number, y0 = 0.15, y1 = H - 0.24) {
  const s = SIGN[facing];
  const alongX = facing === 'n' || facing === 's';
  const n = 7;
  const r = width / n / 1.7;
  for (let i = 0; i < n; i++) {
    const u = pos - width / 2 + (width / n) * (i + 0.5);
    b.cylinder('yellow', alongX ? [u, (y0 + y1) / 2, at + s * 0.01] : [at + s * 0.01, (y0 + y1) / 2, u], r, r, y1 - y0, 8);
  }
}

/** Porta a due ante con cornice, specchiature, maniglie e sopraluce. */
function doubleDoor(b: Builder, facing: Facing, at: number, pos: number, mat = 'door', width = 1.7) {
  const s = SIGN[facing];
  const alongX = facing === 'n' || facing === 's';
  // coordinate locali: u lungo la parete, y in alto, d sporgenza
  const box = (m: string, u0: number, u1: number, y0: number, y1: number, d0: number, d1: number) => {
    if (alongX) b.box(m, pos + u0, pos + u1, y0, y1, at + s * d0, at + s * d1);
    else b.box(m, at + s * d0, at + s * d1, y0, y1, pos + u0, pos + u1);
  };
  const w = width / 2;
  box(mat, -w, w, 0, 2.75, 0, 0.045);
  box('trim', -w - 0.12, -w, 0, 3.55, 0, 0.09);
  box('trim', w, w + 0.12, 0, 3.55, 0, 0.09);
  box('trim', -w - 0.12, w + 0.12, 3.5, 3.64, 0, 0.11);
  box('trim', -w, w, 2.75, 2.86, 0, 0.08);
  box('pane', -w, w, 2.86, 3.5, 0, 0.02);
  for (const u of [-w / 2, 0, w / 2]) box('trim', u - 0.018, u + 0.018, 2.86, 3.5, 0, 0.05);
  box('skirting', -0.008, 0.008, 0, 2.75, 0.04, 0.052);
  for (const side of [-1, 1]) {
    const c = (side * w) / 2;
    for (const [y0, y1] of [
      [0.2, 1.05],
      [1.25, 2.55],
    ]) {
      box('doorPanel', c - w * 0.34, c + w * 0.34, y0, y1, 0.04, 0.058);
    }
    box('brass', side * 0.07 - 0.018, side * 0.07 + 0.018, 1.02, 1.22, 0.05, 0.1);
    box('brass', side * 0.07 - 0.02, side * 0.07 + side * 0.13, 1.1, 1.135, 0.1, 0.125);
  }
}

/** Finestra alta con montanti, davanzale e termosifone. */
function windowUnit(b: Builder, facing: Facing, at: number, pos: number, width: number, y0: number, y1: number, radiator = true) {
  const s = SIGN[facing];
  const alongX = facing === 'n' || facing === 's';
  const sky = new THREE.PlaneGeometry(width, y1 - y0);
  if (facing === 'n') sky.rotateY(Math.PI);
  if (facing === 'e') sky.rotateY(Math.PI / 2);
  if (facing === 'w') sky.rotateY(-Math.PI / 2);
  sky.translate(...((alongX ? [pos, (y0 + y1) / 2, at + s * 0.02] : [at + s * 0.02, (y0 + y1) / 2, pos]) as [number, number, number]));
  b.add('uv:sky', sky);
  const box = (m: string, u0: number, u1: number, ya: number, yb: number, d0: number, d1: number) => {
    if (alongX) b.box(m, pos + u0, pos + u1, ya, yb, at + s * d0, at + s * d1);
    else b.box(m, at + s * d0, at + s * d1, ya, yb, pos + u0, pos + u1);
  };
  const w = width / 2;
  for (const u of [-w, -w / 3, w / 3, w]) box('trim', u - 0.045, u + 0.045, y0, y1, 0.02, 0.09);
  for (const y of [y0, y0 + (y1 - y0) * 0.68, y1]) box('trim', -w - 0.045, w + 0.045, y - 0.045, y + 0.045, 0.02, 0.1);
  box('marble', -w - 0.12, w + 0.12, y0 - 0.1, y0 - 0.045, 0, 0.2);
  if (radiator) {
    const n = Math.floor(width / 0.14);
    for (let i = 0; i < n; i++) {
      const u = -w + 0.1 + (i * (width - 0.2)) / (n - 1);
      box('radiator', u - 0.045, u + 0.045, 0.28, 1.02, 0.05, 0.17);
    }
  }
}

/** Gradini, rampe e ringhiere del vano scala. */
function staircase(b: Builder) {
  const rise = 0.165;
  // Prima rampa, a sinistra: sale verso nord
  for (let i = 0; i < 10; i++) {
    const z1 = -3 - i * 0.29;
    const z0 = z1 - 0.29;
    const top = (i + 1) * rise;
    b.box('riser', S.xw, -1.7, 0, top - 0.045, z0, z1);
    b.box('marble', S.xw, -1.66, top - 0.045, top, z0, z1 + 0.035);
    b.rod('iron', [-1.74, top, z0 + 0.15], [-1.74, top + 0.95, z0 + 0.15], 0.012);
  }
  b.box('riser', S.xw, -1.7, 0, 1.605, S.zn, -5.9);
  b.box('marble', S.xw, -1.66, 1.605, 1.65, S.zn, -5.9);
  b.rod('iron', [-1.74, rise + 0.93, -3.05], [-1.74, 1.65 + 0.95, -5.9], 0.028);

  // Seconda rampa: attraversa il vano salendo verso est
  for (let i = 0; i < 12; i++) {
    const x0 = -1.7 + i * 0.36;
    const top = 1.65 + (i + 1) * rise;
    b.box('marble', x0 - 0.02, x0 + 0.36, top - 0.05, top, S.zn, -6.56);
    b.box('riser', x0, x0 + 0.36, top - 0.22, top - 0.05, S.zn, -6.6);
    for (const dx of [0.09, 0.27]) b.rod('iron', [x0 + dx, top, -6.64], [x0 + dx, top + 0.93, -6.64], 0.012);
    b.sphere('iron', [x0 + 0.18, top + 0.45, -6.64], 0.035, 8);
  }
  const run = 4.32;
  const climb = 12 * rise;
  const slope = Math.atan2(climb, run);
  const len = Math.hypot(run, climb);
  b.block('soffit', [len, 0.1, 1.62], [-1.7 + run / 2, 1.65 + climb / 2 - 0.17, -7.39], [0, 0, slope]);
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    b.block('cornice', [0.07, 0.06, 1.5], [-1.7 + run * t + 0.02, 1.65 + climb * t - 0.245, -7.39], [0, 0, slope]);
  }
  for (const z of [-6.62, -8.12]) b.block('cornice', [len, 0.08, 0.09], [-1.7 + run / 2, 1.65 + climb / 2 - 0.23, z], [0, 0, slope]);
  b.rod('iron', [-1.72, 1.65 + rise + 0.95, -6.64], [2.62, 3.63 + 0.95, -6.64], 0.032);
  b.rod('iron', [-1.72, 1.65 + rise + 0.18, -6.64], [2.62, 3.63 + 0.18, -6.64], 0.016);
  b.box('riser', 2.62, S.xe, 3.41, 3.585, S.zn, -6.6);
  b.box('marble', 2.6, S.xe, 3.585, 3.63, S.zn, -6.56);
  for (let x = 2.75; x < 3.8; x += 0.18) b.rod('iron', [x, 3.63, -6.64], [x, 4.58, -6.64], 0.012);
  b.rod('iron', [2.62, 4.58, -6.64], [S.xe, 4.58, -6.64], 0.032);

  // Gradini che scendono al piano ribassato, sotto la seconda rampa
  for (let i = 0; i < 5; i++) {
    const z1 = -3.1 - i * 0.3;
    const top = -(i + 1) * 0.17;
    b.box('riser', -1.4, 2.6, -0.85, top - 0.045, z1 - 0.3, z1);
    b.box('marble', -1.4, 2.6, top - 0.045, top, z1 - 0.3, z1 + 0.03);
  }
  for (const x of [-1.42, 2.62]) {
    for (let z = -3.2; z > -6.5; z -= 0.3) b.rod('iron', [x, 0, z], [x, 0.95, z], 0.012);
    b.rod('iron', [x, 0.95, -3.15], [x, 0.95, -6.45], 0.028);
  }
}

/** Alberello di bambù in vaso, come nella fotografia dell'atrio. */
function bamboo(b: Builder, x: number, z: number, seed: number) {
  const rnd = seeded(seed);
  b.cylinder('pot', [x, 0.18, z], 0.17, 0.13, 0.36, 20);
  for (let c = 0; c < 4; c++) {
    const a = rnd() * 6.28;
    b.rod('cane', [x + Math.cos(a) * 0.05, 0.3, z + Math.sin(a) * 0.05], [x + Math.cos(a) * 0.14, 1.5 + rnd() * 0.45, z + Math.sin(a) * 0.14], 0.011);
  }
  for (let i = 0; i < 230; i++) {
    const h = 0.6 + rnd() * 1.35;
    const r = 0.05 + rnd() * 0.32 * Math.max(0.15, 1 - Math.abs(h - 1.4) / 1.2);
    const a = rnd() * 6.28;
    const leaf = new THREE.CircleGeometry(0.085, 6);
    leaf.scale(1.55, 0.3, 1);
    leaf.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rnd() * 1.6 - 0.8, a, rnd() * 1.8 - 0.9)));
    leaf.translate(x + Math.cos(a) * r, h, z + Math.sin(a) * r);
    b.add(['leaf1', 'leaf2', 'leaf3'][Math.floor(rnd() * 3)], leaf);
  }
}

function buildStatic() {
  const b = new Builder();
  const over = new Builder(); // elementi in alto, nascosti nella pianta

  // ---- pavimenti
  b.plane('floor', [0, 0, (C.zs + E.zs) / 2], E.xe - E.xw, E.zs - C.zs, 'up');
  b.plane('floor', [0, 0, 0], C.xe - C.xw, C.zs - C.zn, 'up');
  b.plane('floor', [(S.xw - 1.4) / 2, 0, (S.zn + C.zn) / 2], -1.4 - S.xw, C.zn - S.zn, 'up');
  b.plane('floor', [(2.6 + S.xe) / 2, 0, (S.zn + C.zn) / 2], S.xe - 2.6, C.zn - S.zn, 'up');
  b.plane('floor', [0.6, 0, (-3.1 + C.zn) / 2], 4, C.zn + 3.1, 'up');
  b.plane('floor', [0.6, -0.85, (S.zn - 4.6) / 2], 4, -4.6 - S.zn, 'up');
  b.plane('outside', [0, -0.012, E.zs + 4], 16, 8, 'up');

  // ---- braccio sud: ingresso
  wall(b, 'e', E.xw, C.zs, E.zs, { dado: false });
  wall(b, 'w', E.xe, C.zs, E.zs);
  const dw = E.door / 2;
  wall(b, 'n', E.zs, E.xw, -dw);
  wall(b, 'n', E.zs, dw, E.xe);
  b.plane('wall', [0, (E.doorH + H) / 2, E.zs], E.door, H - E.doorH, 'n');
  // spessore del muro e facciata verso strada
  b.plane('stone', [(-9 - dw) / 2, H / 2 + 0.3, E.zs + 0.35], 9 - dw, H + 0.6, 's');
  b.plane('stone', [(9 + dw) / 2, H / 2 + 0.3, E.zs + 0.35], 9 - dw, H + 0.6, 's');
  b.plane('stone', [0, (E.doorH + H + 0.6) / 2, E.zs + 0.35], E.door, H + 0.6 - E.doorH, 's');
  for (const side of [-1, 1]) b.box('trim', side * dw, side * (dw + 0.18), 0, E.doorH + 0.18, E.zs - 0.06, E.zs + 0.42);
  b.box('trim', -dw - 0.18, dw + 0.18, E.doorH, E.doorH + 0.18, E.zs - 0.06, E.zs + 0.42);
  b.box('marble', -dw, dw, 0, 0.012, E.zs - 0.1, E.zs + 0.4);
  // sopraluce a riquadri
  b.box('pane', -dw, dw, E.doorH + 0.18, H - 0.3, E.zs - 0.03, E.zs - 0.01);
  for (let x = -dw; x <= dw + 0.01; x += E.door / 6) b.box('trim', x - 0.022, x + 0.022, E.doorH + 0.18, H - 0.3, E.zs - 0.07, E.zs - 0.01);
  b.box('trim', -dw - 0.02, dw + 0.02, H - 0.33, H - 0.27, E.zs - 0.07, E.zs - 0.01);

  // lesene gialle dietro la bancarella (posizioni ricalcate dalle fotografie)
  pilaster(b, 'e', E.xw, STALL.z + STALL.scale * 3.4, 1.15);
  pilaster(b, 'e', E.xw, STALL.z - STALL.scale * 2.25, 1.06);
  // parete est: porte, bacheche, banco con sedia
  doubleDoor(b, 'w', E.xe, 4.4, 'doorWhite');
  doubleDoor(b, 'w', E.xe, 11.3, 'door', 1.5);
  pilaster(b, 'w', E.xe, 6.1, 0.75);
  pilaster(b, 'w', E.xe, 10, 0.75);
  b.box('wood', 3.3, 3.78, 0.72, 0.76, 7.5, 8.6);
  for (const x of [3.36, 3.72]) for (const z of [7.56, 8.54]) b.rod('steel', [x, 0, z], [x, 0.72, z], 0.02);
  b.box('wood', 3.1, 3.5, 0.44, 0.48, 8.85, 9.25);
  b.box('wood', 3.46, 3.5, 0.6, 0.9, 8.85, 9.25);
  for (const x of [3.13, 3.47]) for (const z of [8.88, 9.22]) b.rod('steel', [x, 0, z], [x, x > 3.3 ? 0.9 : 0.44, z], 0.016);

  // ---- corridoi
  for (const [x0, x1] of [
    [C.xw, S.xw],
    [S.xe, C.xe],
  ]) {
    wall(b, 's', C.zn, x0, x1);
    wall(b, 'n', C.zs, x0, x1);
  }
  wall(b, 'e', C.xw, C.zn, C.zs);
  wall(b, 'w', C.xe, C.zn, C.zs);
  windowUnit(b, 'e', C.xw, 0, 3.4, 1.15, 3.8);
  windowUnit(b, 'w', C.xe, 0, 3.4, 1.15, 3.8);
  for (const side of [-1, 1]) {
    for (const x of [7.6, 13.6, 19.6]) {
      windowUnit(b, 'n', C.zs, side * x, 2.2, 1.6, 3.75);
      const sun = new THREE.PlaneGeometry(2.6, 2.7);
      sun.rotateX(-Math.PI / 2);
      sun.rotateY(0.18);
      sun.translate(side * x - 0.45, 0.009, 0.7);
      b.add('uv:sun', sun);
    }
    for (const x of [8.8, 15.4, 22]) doubleDoor(b, 's', C.zn, side * x);
    for (const x of [5.4, 12.1, 18.7]) pilaster(b, 's', C.zn, side * x, 0.8);
    for (const x of [4.9, 10.6, 16.6, 22.6]) pilaster(b, 'n', C.zs, side * x, 0.7);
    for (const x of [6.8, 13.2, 19.6, 25]) over.box('cornice', side * x - 0.17, side * x + 0.17, H - 0.3, H, C.zn, C.zs);
  }
  for (const z of [5.8, 9.6]) over.box('cornice', E.xw, E.xe, H - 0.3, H, z - 0.17, z + 0.17);
  // panca nel corridoio ovest e banco in quello est
  b.box('wood', -12.4, -10.9, 0.44, 0.5, -2.5, -2.12);
  for (const x of [-12.3, -11.0]) b.box('steel', x - 0.025, x + 0.025, 0, 0.44, -2.48, -2.14);
  b.box('wood', 17, 18.2, 0.72, 0.76, -2.55, -2.05);
  for (const x of [17.06, 18.14]) for (const z of [-2.5, -2.1]) b.rod('steel', [x, 0, z], [x, 0.72, z], 0.02);

  // ---- soffitti
  b.plane('ceiling', [0, H, (C.zs + E.zs) / 2], E.xe - E.xw, E.zs - C.zs, 'down');
  b.plane('ceiling', [0, H, 0], C.xe - C.xw, C.zs - C.zn, 'down');
  b.plane('ceiling', [0, S.height, (S.zn + C.zn) / 2], S.xe - S.xw, C.zn - S.zn, 'down');

  // ---- vano scala
  wall(b, 'e', S.xw, S.zn, C.zn, { h: S.height });
  wall(b, 'w', S.xe, S.zn, C.zn, { h: S.height });
  wall(b, 's', S.zn, S.xw, -1.4, { h: S.height });
  wall(b, 's', S.zn, 2.6, S.xe, { h: S.height });
  wall(b, 's', S.zn, -1.4, 2.6, { h: S.height, y0: -0.85 });
  b.plane('dado', [-1.4, -0.425, (S.zn - 3.1) / 2], -3.1 - S.zn, 0.85, 'e');
  b.plane('dado', [2.6, -0.425, (S.zn - 3.1) / 2], -3.1 - S.zn, 0.85, 'w');
  staircase(b);
  // porta rossa e bacheca in legno sotto la rampa
  b.box('trim', 0.82, 1.98, -0.85, 1.32, S.zn, S.zn + 0.06);
  b.box('red', 0.9, 1.9, -0.85, 1.24, S.zn + 0.03, S.zn + 0.09);
  b.box('brass', 1.74, 1.8, 0.12, 0.28, S.zn + 0.09, S.zn + 0.13);
  b.box('door', -0.95, 0.25, 0.1, 1.05, S.zn, S.zn + 0.07);
  for (const x of [-0.62, -0.08]) b.box('paper', x - 0.2, x + 0.2, 0.3, 0.82, S.zn + 0.06, S.zn + 0.08);
  windowUnit(b, 's', S.zn, 0, 2.6, 4.6, 6.5, false);

  // ---- soglia tra atrio e scale
  for (const x of [-3.5, 3.5]) {
    b.box('wall', x - 0.32, x + 0.32, 0, H, -2.9, -2.42);
    b.box('skirting', x - 0.35, x + 0.35, 0, 0.5, -2.93, -2.39);
    pilaster(b, 's', -2.42, x, 0.52, 1.9, H - 0.65);
  }
  over.box('wall', S.xw, S.xe, 3.86, H, -2.78, -2.52);
  over.box('cornice', S.xw, S.xe, 3.82, 3.92, -2.82, -2.48);
  over.plane('wall', [0, (H + S.height) / 2, C.zn - 0.02], S.xe - S.xw, S.height - H, 'n');
  // estintore e cartello sul pilastro destro
  b.cylinder('red', [3.5, 1.05, -2.3], 0.095, 0.095, 0.56, 18);
  b.sphere('red', [3.5, 1.33, -2.3], 0.095, 14);
  b.box('iron', 3.46, 3.54, 1.4, 1.5, -2.34, -2.26);
  b.box('red', 3.34, 3.66, 1.62, 1.96, -2.42, -2.4);
  b.box('paper', 3.46, 3.54, 1.69, 1.89, -2.4, -2.392);

  bamboo(b, -1.95, -2.33, 17);
  bamboo(b, 2.78, -2.3, 41);

  // ---- lampade a sospensione
  const lamps: [number, number, number][] = [
    [0, H - 0.75, 0],
    [0, H - 0.75, 5.8],
    [0, H - 0.75, 10.4],
    [0, 6, -5],
  ];
  for (const x of [6.8, 13.2, 19.6]) lamps.push([x, H - 0.75, 0], [-x, H - 0.75, 0]);
  for (const [x, y, z] of lamps) {
    over.cylinder('iron', [x, y + (z < -3 ? 0.62 : 0.42), z], 0.012, 0.012, z < -3 ? 1 : 0.62, 6);
    over.sphere('lamp', [x, y, z], 0.17, 18);
    over.cylinder('brass', [x, y + 0.17, z], 0.07, 0.09, 0.07, 16);
  }

  return { main: b.build(), overhead: over.build() };
}

/** Sezioni dei muri disegnate solo nella vista dall'alto. */
function buildCaps() {
  const b = new Builder();
  const t = 0.34;
  const y0 = H - 0.02;
  const y1 = H;
  const dw = E.door / 2;
  b.box('cap', E.xw - t, E.xw, y0, y1, C.zs, E.zs + t);
  b.box('cap', E.xe, E.xe + t, y0, y1, C.zs, E.zs + t);
  b.box('cap', E.xw, -dw, y0, y1, E.zs, E.zs + t);
  b.box('cap', dw, E.xe, y0, y1, E.zs, E.zs + t);
  for (const [x0, x1] of [
    [C.xw - t, E.xw],
    [E.xe, C.xe + t],
  ]) {
    b.box('cap', x0, x1, y0, y1, C.zs, C.zs + t);
    b.box('cap', x0, x1, y0, y1, C.zn - t, C.zn);
  }
  b.box('cap', C.xw - t, C.xw, y0, y1, C.zn, C.zs);
  b.box('cap', C.xe, C.xe + t, y0, y1, C.zn, C.zs);
  b.box('cap', S.xw - t, S.xw, y0, y1, S.zn - t, C.zn - t);
  b.box('cap', S.xe, S.xe + t, y0, y1, S.zn - t, C.zn - t);
  b.box('cap', S.xw, S.xe, y0, y1, S.zn - t, S.zn);
  return b.build();
}

function useMaterials() {
  return useMemo(() => {
    const std = (opts: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ roughness: 0.85, ...opts });
    const basic = (opts: THREE.MeshBasicMaterialParameters) => new THREE.MeshBasicMaterial(opts);
    const wood = woodTexture('#8a572d', 5);
    const door = woodTexture('#6d482c', 12, [0.9, 1.8]);
    const m: Record<string, THREE.Material> = {
      floor: std({ map: floorTexture(), roughness: 0.34 }),
      outside: std({ map: plasterTexture('#b7a991', 31, [1.5, 1.5]) }),
      wall: std({ map: plasterTexture('#ece6d9', 4), roughness: 0.93 }),
      dado: std({ map: plasterTexture('#e2a833', 6), roughness: 0.72 }),
      yellow: std({ map: plasterTexture('#efb728', 8, [1, 1]), roughness: 0.62 }),
      stone: std({ map: plasterTexture('#c7ab80', 17, [1.4, 0.7]), roughness: 0.95 }),
      ceiling: std({ color: '#f2ede1', roughness: 1, emissive: '#433d31' }),
      cornice: std({ color: '#e2dac8', roughness: 0.8 }),
      soffit: std({ color: '#a9a397', roughness: 0.85 }),
      line: std({ color: '#7d5a24', roughness: 0.6 }),
      skirting: std({ color: '#231e1b', roughness: 0.45 }),
      trim: std({ color: '#c3b79a', roughness: 0.5 }),
      door: std({ map: door, roughness: 0.48 }),
      doorPanel: std({ color: '#7a5434', roughness: 0.4 }),
      doorWhite: std({ color: '#e7e3d8', roughness: 0.45 }),
      wood: std({ map: wood, roughness: 0.5 }),
      red: std({ color: '#a32c21', roughness: 0.35 }),
      iron: std({ color: '#1f1b19', metalness: 0.65, roughness: 0.42 }),
      steel: std({ color: '#5d5a57', metalness: 0.7, roughness: 0.35 }),
      brass: std({ color: '#c59a4e', metalness: 0.95, roughness: 0.28 }),
      marble: std({ map: plasterTexture('#d6cfc0', 27, [0.8, 0.8]), roughness: 0.28 }),
      riser: std({ map: plasterTexture('#a79f90', 29, [1, 1]), roughness: 0.6 }),
      radiator: std({ color: '#d9d5ca', metalness: 0.35, roughness: 0.4 }),
      paper: std({ color: '#efeadc', roughness: 0.9 }),
      pot: std({ color: '#1d1a19', roughness: 0.35 }),
      cane: std({ color: '#8a7a45' }),
      leaf1: std({ color: '#4f6b31', side: THREE.DoubleSide, roughness: 0.6 }),
      leaf2: std({ color: '#6c8442', side: THREE.DoubleSide, roughness: 0.6 }),
      leaf3: std({ color: '#3d5729', side: THREE.DoubleSide, roughness: 0.6 }),
      pane: std({ color: '#cfe4e6', transparent: true, opacity: 0.3, roughness: 0.06, metalness: 0.2, depthWrite: false }),
      lamp: basic({ color: '#fff0c9', toneMapped: false }),
      cap: basic({ color: '#241812', toneMapped: false, fog: false }),
      'uv:sky': basic({ map: skyTexture(), toneMapped: false }),
      'uv:ao': basic({ map: occlusionTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }),
      'uv:sun': basic({ map: sunPatchTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.55 }),
    };
    return m;
  }, []);
}

const RECEIVES = new Set(['floor', 'wall', 'dado', 'yellow']);

/** Ante vetrate del portone, con telaio a riquadri. */
function EntranceDoors({ materials }: { materials: Record<string, THREE.Material> }) {
  const half = E.door / 2;
  const leaf = useMemo(() => {
    const b = new Builder();
    const h = E.doorH;
    b.box('pane', 0.08, half - 0.08, 0.95, h - 0.08, -0.008, 0.008);
    b.box('doorWhite', 0, half, 0.02, 0.95, -0.03, 0.03);
    b.box('trim', 0.14, half - 0.14, 0.18, 0.78, -0.042, 0.042);
    for (const x of [0.04, half - 0.04]) b.box('trim', x - 0.04, x + 0.04, 0.02, h, -0.035, 0.035);
    b.box('trim', half / 2 - 0.02, half / 2 + 0.02, 0.95, h, -0.03, 0.03);
    for (const y of [0.98, 2.45, h - 0.04]) b.box('trim', 0, half, y - 0.04, y + 0.04, -0.035, 0.035);
    for (const z of [-0.07, 0.07]) b.box('brass', half - 0.16, half - 0.12, 1.0, 1.4, z - 0.02, z + 0.02);
    return b.build();
  }, [half]);
  const left = useRef<THREE.Group>(null);
  const right = useRef<THREE.Group>(null);

  useFrame((_, delta) => {
    // le porte si aprono mentre il visitatore si avvicina
    if (walker.door < 1 && walker.z < 16.2) walker.door = Math.min(1, walker.door + Math.min(delta, 0.1) * 0.85);
    const t = walker.door * walker.door * (3 - 2 * walker.door);
    if (left.current) left.current.rotation.y = t * 1.72;
    if (right.current) right.current.rotation.y = -t * 1.72;
  });

  return (
    <group position={[0, 0, E.zs - 0.02]}>
      {[-1, 1].map((side) => (
        <group key={side} position={[side * half, 0, 0]} ref={side < 0 ? left : right}>
          <group scale={[-side, 1, 1]}>
            {leaf.map((p) => (
              <mesh key={p.mat} geometry={p.geometry} material={materials[p.mat]} raycast={() => null} />
            ))}
          </group>
        </group>
      ))}
    </group>
  );
}

/** Cerchio che indica dove si andrà toccando il pavimento. */
function useFloorMarker(enabled: boolean) {
  const ring = useRef<THREE.Group>(null);
  const goal = useRef(0);

  useEffect(() => {
    if (!enabled) document.body.style.cursor = '';
  }, [enabled]);

  useFrame(({ clock }) => {
    const g = ring.current;
    if (!g) return;
    g.visible = enabled && (goal.current === 1 || walker.path.length > 0);
    if (walker.path.length) {
      const [x, z] = walker.path[walker.path.length - 1];
      g.position.set(x, g.position.y, z);
    }
    g.scale.setScalar(reducedMotion() ? 1 : 1 + Math.sin(clock.elapsedTime * 4) * 0.07);
  });

  const handlers = enabled
    ? {
        onPointerMove: (e: ThreeEvent<PointerEvent>) => {
          if (e.pointerType !== 'mouse' || walker.path.length) return;
          goal.current = 1;
          ring.current?.position.set(e.point.x, e.point.y + 0.012, e.point.z);
        },
        onPointerOut: () => (goal.current = 0),
        onClick: (e: ThreeEvent<MouseEvent>) => {
          if (e.delta > 8) return;
          goal.current = 0;
          ring.current?.position.set(e.point.x, e.point.y + 0.012, e.point.z);
          walkTo(e.point.x, e.point.z);
        },
      }
    : {};

  return { ring, handlers };
}

interface Props {
  /** il visitatore è a piedi: toccando il pavimento si cammina */
  walking: boolean;
  plan: boolean;
}

export default function Architecture({ walking, plan }: Props) {
  const materials = useMaterials();
  const built = useMemo(buildStatic, []);
  const caps = useMemo(buildCaps, []);
  const [banner, rollup, boardGrey, boardCork] = useTexture([
    sceneUrl('stendardo.webp'),
    sceneUrl('rollup.webp'),
    sceneUrl('bacheca-grigia.webp'),
    sceneUrl('bacheca-sughero.webp'),
  ]);
  for (const t of [banner, rollup, boardGrey, boardCork]) {
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
  }
  const shadow = useMemo(shadowTexture, []);
  const marker = useFloorMarker(walking);

  const meshes = (parts: typeof built.main) =>
    parts.map((p) => (
      <mesh
        key={p.mat}
        geometry={p.geometry}
        material={materials[p.mat]}
        receiveShadow={RECEIVES.has(p.mat)}
        renderOrder={p.mat === 'pane' ? 2 : 0}
        {...(p.mat === 'floor' ? marker.handlers : { raycast: () => null })}
      />
    ));

  return (
    <group>
      {meshes(built.main)}
      <group visible={!plan}>
        {meshes(built.overhead)}
        {/* stendardo del liceo, ripreso dalla fotografia */}
        <mesh position={[0.45, 3.08, -2.34]} raycast={() => null}>
          <planeGeometry args={[1.95, (1.95 * 476) / 600]} />
          <meshBasicMaterial map={banner} side={THREE.DoubleSide} toneMapped={false} />
        </mesh>
        <mesh position={[0.3, 2.31, -2.35]} rotation={[0, 0, Math.PI / 2]} raycast={() => null}>
          <cylinderGeometry args={[0.012, 0.012, 5.7, 8]} />
          <meshStandardMaterial color="#d8d4cc" metalness={0.6} roughness={0.35} />
        </mesh>
      </group>
      {plan && caps.map((p) => <mesh key={p.mat} geometry={p.geometry} material={materials[p.mat]} raycast={() => null} />)}

      <EntranceDoors materials={materials} />

      {/* roll-up Erasmus+ */}
      <group position={[-2.72, 0, -2.08]} rotation={[0, 0.2, 0]}>
        <mesh position={[0, 0.98, 0]} raycast={() => null}>
          <planeGeometry args={[0.8, 1.85]} />
          <meshBasicMaterial map={rollup} toneMapped={false} />
        </mesh>
        <mesh position={[0, 0.035, 0]} raycast={() => null}>
          <boxGeometry args={[0.9, 0.07, 0.24]} />
          <meshStandardMaterial color="#b9bcbf" metalness={0.7} roughness={0.35} />
        </mesh>
      </group>

      {/* bacheche della parete est, dalle fotografie */}
      {(
        [
          [boardGrey, 7.4, 1.5, 1.5],
          [boardCork, 9.05, 1.35, 1.26],
        ] as const
      ).map(([map, z, w, h]) => (
        <group key={z} position={[E.xe - 0.04, 2.2, z]} rotation={[0, -Math.PI / 2, 0]}>
          <mesh raycast={() => null}>
            <planeGeometry args={[w, h]} />
            <meshStandardMaterial map={map} roughness={0.9} />
          </mesh>
          <mesh position={[0, 0, -0.012]} raycast={() => null}>
            <boxGeometry args={[w + 0.09, h + 0.09, 0.02]} />
            <meshStandardMaterial color="#4a3020" roughness={0.6} />
          </mesh>
        </group>
      ))}

      {[
        [-1.95, -2.33],
        [2.78, -2.3],
        [-2.72, -2.08],
      ].map(([x, z]) => (
        <mesh key={x} position={[x, 0.007, z]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
          <planeGeometry args={[0.9, 0.7]} />
          <meshBasicMaterial map={shadow} transparent depthWrite={false} />
        </mesh>
      ))}

      <group ref={marker.ring} visible={false}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
          <ringGeometry args={[0.2, 0.26, 40]} />
          <meshBasicMaterial color="#fff2d6" transparent opacity={0.9} depthWrite={false} toneMapped={false} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
          <circleGeometry args={[0.07, 24]} />
          <meshBasicMaterial color="#b0492a" toneMapped={false} />
        </mesh>
      </group>

      {plan &&
        (
          [
            ['Ingresso · sud', 0, E.zs + 1.4],
            ['Scale · nord', 0, S.zn - 1.3],
            ['Corridoio ovest', -15, 0],
            ['Corridoio est', 15, 0],
            ['Bancarella', STALL.x + 0.4, STALL.z],
            ['Atrio', 0.4, 0],
          ] as const
        ).map(([label, x, z]) => (
          <Html key={label} position={[x, H, z]} center zIndexRange={[15, 0]} style={{ pointerEvents: 'none' }}>
            <span className="plan-label">{label}</span>
          </Html>
        ))}
    </group>
  );
}
