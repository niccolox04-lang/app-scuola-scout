// Dà volume ai ritagli fotografici: la forma nasce dalla sagoma vera dell'oggetto,
// la superficie è la sua fotografia.
import * as THREE from 'three';

export type Shape = 'lathe' | 'puff' | 'cloth' | 'plane';

/** Oggetti tondi: la sagoma viene fatta ruotare attorno all'asse verticale. */
const LATHE = new Set([
  'cesto-arcobaleno',
  'cesto-viola',
  'cesto-arancio',
  'cestino-rosso',
  'cestino-chiaro',
  'cesto-grande',
  'calice-arancio',
  'calice-dipinto',
  'tamburi-djembe',
  'zucca-perline',
]);
const CLOTH = new Set(['batik', 'telo-blu', 'coperta']);
const PLANE = new Set([
  'dipinto-frutta',
  'dipinto-chignon',
  'cartello-karite',
  'cartello-incensi',
  'cartello-tuareg',
  'bracciali-turchese',
  'bracciali-argento',
  'bracciali-rosa',
  'anelli-orecchini',
]);

/** Spessore di ogni oggetto, in proporzione alla larghezza. */
const DEPTH: Record<string, number> = {
  'bambole-tessuto': 0.11,
  'bambola-perline': 0.26,
  'bambola-appesa': 0.2,
  'busto-scuro': 0.3,
  'elefanti-legno': 0.3,
  'pannello-intarsiato': 0.13,
  'pannello-habari': 0.09,
  'zucca-arancio': 0.36,
  'tamburi-ceramica': 0.14,
  'piatto-giallo': 0.07,
  'telo-kente': 0.05,
  'ciotole-legno': 0.1,
  'cucchiai-intrecciati': 0.045,
  'cucchiaio-inciso': 0.045,
  'marsupio-cuoio': 0.17,
  'scatolina-traforata': 0.22,
  'portafoglio-nero': 0.06,
  'portafoglio-fucsia': 0.09,
  'custodia-decorata': 0.07,
  'astuccio-conchiglie': 0.14,
  'pettine-legno': 0.03,
  'pulmino-dakar': 0.2,
  incensi: 0.07,
  portachiavi: 0.07,
  'bracciali-scuri': 0.035,
  'rose-deserto': 0.13,
  'vassoio-collane': 0.06,
  'scatola-intrecciata': 0.22,
  'burro-karite': 0.05,
  'cofanetto-oli': 0.18,
  'profumo-ambra': 0.18,
  stoffe: 0.07,
  biglietti: 0.04,
  ventagli: 0.09,
  berretto: 0.12,
};

export const shapeOf = (id: string): Shape => (LATHE.has(id) ? 'lathe' : CLOTH.has(id) ? 'cloth' : PLANE.has(id) ? 'plane' : 'puff');

export const depthOf = (id: string, w: number) => (DEPTH[id] ?? 0.15) * w;

/** Trasparenza dell'immagine ricampionata a cols × rows. */
function alphaOf(image: CanvasImageSource, cols: number, rows: number) {
  const canvas = document.createElement('canvas');
  canvas.width = cols;
  canvas.height = rows;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(image, 0, 0, cols, rows);
  const data = ctx.getImageData(0, 0, cols, rows).data;
  const alpha = new Uint8Array(cols * rows);
  for (let i = 0; i < alpha.length; i++) alpha[i] = data[i * 4 + 3];
  return alpha;
}

const LIGHT = new THREE.Vector3(-0.35, 0.55, 0.75).normalize();

/** Ombreggiatura fissa sui vertici: il volume si legge senza alterare i colori della foto. */
function shade(g: THREE.BufferGeometry, base = 0.66, gain = 0.4) {
  g.computeVertexNormals();
  const n = g.attributes.normal;
  const colors = new Float32Array(n.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < n.count; i++) {
    v.fromBufferAttribute(n, i);
    const c = Math.min(1.04, base + gain * Math.max(0, v.dot(LIGHT)));
    colors.set([c, c, c], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

export function latheGeometry(image: CanvasImageSource, w: number, h: number) {
  const COLS = 96;
  const ROWS = 56;
  const SEG = 36;
  const alpha = alphaOf(image, COLS, ROWS);
  const rows: { y: number; v: number; r: number; uc: number; hu: number }[] = [];
  for (let row = 0; row < ROWS; row++) {
    let left = COLS;
    let right = -1;
    for (let col = 0; col < COLS; col++) {
      if (alpha[row * COLS + col] > 120) {
        left = Math.min(left, col);
        right = col;
      }
    }
    if (right < left) continue;
    const hu = (right - left + 1) / 2 / COLS;
    const v = 1 - (row + 0.5) / ROWS;
    rows.push({ y: (v - 0.5) * h, v, r: hu * w, uc: (left + right + 1) / 2 / COLS, hu });
  }
  // contorno addolcito
  const smooth = rows.map((row, i) => {
    const a = rows[Math.max(0, i - 1)];
    const b = rows[Math.min(rows.length - 1, i + 1)];
    return { ...row, r: (a.r + 2 * row.r + b.r) / 4 };
  });
  const profile = [{ ...smooth[0], r: 0 }, ...smooth, { ...smooth[smooth.length - 1], r: 0 }];

  const pos: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (const p of profile) {
    for (let s = 0; s <= SEG; s++) {
      const a = (s / SEG) * Math.PI * 2 - Math.PI;
      pos.push(p.r * Math.sin(a), p.y, p.r * Math.cos(a));
      // davanti la fotografia, dietro la stessa specchiata
      const turn = Math.asin(Math.sin(a)) / (Math.PI / 2);
      uv.push(p.uc + turn * p.hu * 0.93, p.v);
    }
  }
  for (let i = 0; i < profile.length - 1; i++) {
    for (let s = 0; s < SEG; s++) {
      const a = i * (SEG + 1) + s;
      const b = a + SEG + 1;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return shade(g);
}

/** Due gusci bombati cuciti lungo il bordo della sagoma. */
export function puffGeometry(image: CanvasImageSource, w: number, h: number, depth: number, back: number, detail: number) {
  const cols = w >= h ? detail : Math.max(8, Math.round((detail * w) / h));
  const rows = w >= h ? Math.max(8, Math.round((detail * h) / w)) : detail;
  const nx = cols + 1;
  const ny = rows + 1;
  const alpha = alphaOf(image, nx, ny);
  // distanza di ogni punto dal bordo della sagoma
  const dist = new Float32Array(nx * ny);
  for (let i = 0; i < dist.length; i++) {
    const x = i % nx;
    const y = (i / nx) | 0;
    dist[i] = alpha[i] > 110 && x > 0 && y > 0 && x < nx - 1 && y < ny - 1 ? 1e6 : 0;
  }
  const relax = (i: number, j: number, cost: number) => {
    if (dist[j] + cost < dist[i]) dist[i] = dist[j] + cost;
  };
  for (let y = 1; y < ny - 1; y++)
    for (let x = 1; x < nx - 1; x++) {
      const i = y * nx + x;
      relax(i, i - 1, 1);
      relax(i, i - nx, 1);
      relax(i, i - nx - 1, 1.41);
      relax(i, i - nx + 1, 1.41);
    }
  for (let y = ny - 2; y > 0; y--)
    for (let x = nx - 2; x > 0; x--) {
      const i = y * nx + x;
      relax(i, i + 1, 1);
      relax(i, i + nx, 1);
      relax(i, i + nx + 1, 1.41);
      relax(i, i + nx - 1, 1.41);
    }
  const R = Math.max(2, Math.min(cols, rows) * 0.34);
  const height = (i: number) => {
    const t = Math.min(1, dist[i] / R);
    return depth * Math.sqrt(1 - (1 - t) * (1 - t));
  };

  const pos: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (const face of [1, -back]) {
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++) {
        const i = y * nx + x;
        pos.push((x / cols - 0.5) * w, (0.5 - y / rows) * h, height(i) * face);
        uv.push(x / cols, 1 - y / rows);
      }
  }
  const n = nx * ny;
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      const a = y * nx + x;
      const b = a + nx;
      if (!(alpha[a] > 40 || alpha[a + 1] > 40 || alpha[b] > 40 || alpha[b + 1] > 40)) continue;
      index.push(a, b, a + 1, b, b + 1, a + 1);
      index.push(a + n, a + 1 + n, b + n, b + n, a + 1 + n, b + 1 + n);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return shade(g);
}

/** Tessuto appeso, con le pieghe che cadono dall'alto. */
export function clothGeometry(w: number, h: number) {
  const g = new THREE.PlaneGeometry(w, h, 40, 28);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) / w + 0.5;
    const drop = 0.5 - p.getY(i) / h;
    p.setZ(i, Math.sin(u * Math.PI * 7) * 0.022 * drop + Math.sin(u * Math.PI * 3 + 1) * 0.012);
  }
  return shade(g, 0.55, 0.62);
}

/** Piano senza volume (quadri, cartelli, fotografie dall'alto). */
export const planeGeometry = (w: number, h: number) => new THREE.PlaneGeometry(w, h);
