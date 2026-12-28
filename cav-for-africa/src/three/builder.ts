// Raccoglie la geometria fissa per materiale e la fonde: migliaia di pezzi, poche chiamate di disegno.
// Le coordinate UV sono in metri, così ogni materiale si ripete con la stessa scala ovunque.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type V3 = [number, number, number];

function worldUv(g: THREE.BufferGeometry) {
  const pos = g.attributes.position;
  const nor = g.attributes.normal;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(nor.getX(i));
    const ny = Math.abs(nor.getY(i));
    const nz = Math.abs(nor.getZ(i));
    const u = ny >= nx && ny >= nz ? pos.getX(i) : nx >= nz ? pos.getZ(i) : pos.getX(i);
    const v = ny >= nx && ny >= nz ? pos.getZ(i) : pos.getY(i);
    uv[i * 2] = u;
    uv[i * 2 + 1] = v;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

export class Builder {
  private parts = new Map<string, THREE.BufferGeometry[]>();

  add(mat: string, g: THREE.BufferGeometry) {
    const list = this.parts.get(mat);
    if (list) list.push(g);
    else this.parts.set(mat, [g]);
  }

  /** Parallelepipedo dagli estremi. */
  box(mat: string, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) {
    const g = new THREE.BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0));
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    this.add(mat, g);
  }

  /** Scatola centrata, eventualmente ruotata (angoli di Eulero). */
  block(mat: string, size: V3, pos: V3, rot?: V3) {
    const g = new THREE.BoxGeometry(...size);
    if (rot) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot)));
    g.translate(...pos);
    this.add(mat, g);
  }

  /**
   * Superficie a una sola faccia, rivolta verso `facing`.
   * Vista da dietro sparisce: la pianta dall'alto e le visuali esterne restano libere.
   */
  plane(mat: string, center: V3, w: number, h: number, facing: 'n' | 's' | 'e' | 'w' | 'up' | 'down') {
    const g = new THREE.PlaneGeometry(w, h);
    if (facing === 'n') g.rotateY(Math.PI);
    if (facing === 'e') g.rotateY(Math.PI / 2);
    if (facing === 'w') g.rotateY(-Math.PI / 2);
    if (facing === 'up') g.rotateX(-Math.PI / 2);
    if (facing === 'down') g.rotateX(Math.PI / 2);
    g.translate(...center);
    this.add(mat, g);
  }

  cylinder(mat: string, pos: V3, rTop: number, rBottom: number, h: number, seg = 10, rot?: V3) {
    const g = new THREE.CylinderGeometry(rTop, rBottom, h, seg);
    if (rot) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot)));
    g.translate(...pos);
    this.add(mat, g);
  }

  /** Tondino tra due punti (corrimano, montanti, corde). */
  rod(mat: string, a: V3, b: V3, radius: number, seg = 8) {
    const from = new THREE.Vector3(...a);
    const to = new THREE.Vector3(...b);
    const dir = to.clone().sub(from);
    const g = new THREE.CylinderGeometry(radius, radius, dir.length(), seg);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
    g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    this.add(mat, g);
  }

  sphere(mat: string, pos: V3, r: number, seg = 14) {
    const g = new THREE.SphereGeometry(r, seg, Math.ceil(seg * 0.7));
    g.translate(...pos);
    this.add(mat, g);
  }

  build(): { mat: string; geometry: THREE.BufferGeometry }[] {
    return [...this.parts].map(([mat, list]) => {
      // i materiali "uv:" (sfumature, cielo) conservano le proprie coordinate
      const merged = mergeGeometries(mat.startsWith('uv:') ? list : list.map(worldUv), false)!;
      list.forEach((g) => g.dispose());
      return { mat, geometry: merged };
    });
  }
}
