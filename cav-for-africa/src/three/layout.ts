// Disposizione della bancarella, in metri, ricalcata dalle fotografie.
// Coordinate locali: x verso destra, y in alto, z verso chi guarda.
import type { ZoneId } from '../data/products';
import { ITEM_META } from '../lib/assets';

export type Vec3 = [number, number, number];

export type Placement =
  /** Oggetto appoggiato e rivolto verso il visitatore. pos = base. */
  | { id: string; kind: 'stand'; pos: Vec3; w: number }
  /** Oggetto adagiato su un piccolo piano inclinato. pos = bordo vicino, tilt in gradi dall'orizzontale. */
  | { id: string; kind: 'flat'; pos: Vec3; w: number; tilt: number; rim?: string }
  /** Oggetto appeso. pos = bordo superiore. rod = altezza del sostegno per i lacci. */
  | { id: string; kind: 'hang'; pos: Vec3; w: number; rod?: number; strap?: string }
  /** Quadro o telo fisso. pos = base. */
  | { id: string; kind: 'wall'; pos: Vec3; w: number }
  /** Collana modellata in 3D. pos = gancio. */
  | { id: string; kind: 'beads'; pos: Vec3; length: number; colors: string[]; pendant?: string };

const T = 0.8; // piano del tavolo centrale
const B = 0.76; // tavolo incensi e bambole
const F = 0.7; // tavolo dei tessuti
export const J = 0.74; // tavoli bianchi dei gioielli

export const PLACEMENTS: Placement[] = [
  // Scaffale: mensola alta
  { id: 'cesto-arcobaleno', kind: 'stand', pos: [-1.68, 1.84, -0.9], w: 0.42 },
  { id: 'cesto-viola', kind: 'stand', pos: [-1.23, 1.84, -0.9], w: 0.3 },
  { id: 'cesto-arancio', kind: 'stand', pos: [-0.84, 1.84, -0.9], w: 0.31 },
  { id: 'calice-arancio', kind: 'stand', pos: [-0.45, 1.84, -0.9], w: 0.17 },
  { id: 'calice-dipinto', kind: 'stand', pos: [-0.1, 1.84, -0.9], w: 0.2 },
  // Scaffale: mensola bassa
  { id: 'cestino-chiaro', kind: 'stand', pos: [-1.7, 1.24, -0.88], w: 0.23 },
  { id: 'cestino-rosso', kind: 'stand', pos: [-1.3, 1.24, -0.88], w: 0.27 },
  { id: 'pannello-habari', kind: 'stand', pos: [-0.12, 1.24, -0.86], w: 0.22 },
  {
    id: 'collana-colorata',
    kind: 'beads',
    pos: [-0.88, 1.8, -0.68],
    length: 0.58,
    colors: ['#e9e2cf', '#2f6fb5', '#c8392f', '#e2c24a', '#8b8f94', '#3d8a63'],
  },
  {
    id: 'collana-disco',
    kind: 'beads',
    pos: [-0.5, 1.8, -0.68],
    length: 0.52,
    colors: ['#1d1512', '#2a1c17', '#6b2a1f'],
    pendant: '#6d6044',
  },

  // Tavolo centrale: fila in fondo
  { id: 'cesto-grande', kind: 'stand', pos: [-2.26, T, 0.5], w: 0.36 },
  { id: 'zucca-perline', kind: 'stand', pos: [-1.83, T, 0.52], w: 0.33 },
  { id: 'pannello-intarsiato', kind: 'stand', pos: [-1.42, T, 0.5], w: 0.24 },
  { id: 'busto-scuro', kind: 'stand', pos: [-1.1, T, 0.58], w: 0.13 },
  { id: 'tamburi-djembe', kind: 'stand', pos: [-0.8, T, 0.5], w: 0.22 },
  { id: 'tamburi-ceramica', kind: 'stand', pos: [-0.22, T, 0.52], w: 0.68 },
  { id: 'bambola-perline', kind: 'stand', pos: [0.31, T, 0.58], w: 0.21 },
  { id: 'elefanti-legno', kind: 'stand', pos: [0.62, T, 0.52], w: 0.27 },
  { id: 'piatto-giallo', kind: 'stand', pos: [0.98, T, 0.48], w: 0.36 },
  // Fila di mezzo
  { id: 'telo-kente', kind: 'flat', pos: [-2.13, T, 1.14], w: 0.52, tilt: 26 },
  { id: 'zucca-arancio', kind: 'stand', pos: [-1.59, T, 0.98], w: 0.42 },
  { id: 'cofanetto-oli', kind: 'stand', pos: [-1.14, T, 0.98], w: 0.27 },
  { id: 'profumo-ambra', kind: 'stand', pos: [-0.79, T, 0.98], w: 0.29 },
  { id: 'rose-deserto', kind: 'flat', pos: [-0.38, T, 1.08], w: 0.4, tilt: 36 },
  { id: 'vassoio-collane', kind: 'flat', pos: [0.05, T, 1.1], w: 0.3, tilt: 30 },
  { id: 'scatola-intrecciata', kind: 'stand', pos: [0.4, T, 0.96], w: 0.26 },
  { id: 'burro-karite', kind: 'flat', pos: [0.76, T, 1.1], w: 0.4, tilt: 38 },
  { id: 'cartello-karite', kind: 'stand', pos: [0.72, T, 0.76], w: 0.34 },
  { id: 'biglietti', kind: 'stand', pos: [1.08, T, 0.88], w: 0.26 },
  // Fila davanti
  { id: 'ciotole-legno', kind: 'flat', pos: [-2.15, T, 1.52], w: 0.46, tilt: 24 },
  { id: 'cucchiai-intrecciati', kind: 'flat', pos: [-1.66, T, 1.52], w: 0.44, tilt: 18 },
  { id: 'cucchiaio-inciso', kind: 'flat', pos: [-1.19, T, 1.48], w: 0.4, tilt: 24 },
  { id: 'marsupio-cuoio', kind: 'flat', pos: [-0.79, T, 1.54], w: 0.23, tilt: 24 },
  { id: 'scatolina-traforata', kind: 'stand', pos: [-0.47, T, 1.42], w: 0.17 },
  { id: 'portafoglio-nero', kind: 'flat', pos: [-0.21, T, 1.5], w: 0.22, tilt: 34 },
  { id: 'custodia-decorata', kind: 'flat', pos: [0.05, T, 1.5], w: 0.17, tilt: 34 },
  { id: 'portafoglio-fucsia', kind: 'flat', pos: [0.27, T, 1.5], w: 0.15, tilt: 34 },
  { id: 'astuccio-conchiglie', kind: 'stand', pos: [0.56, T, 1.42], w: 0.34 },
  { id: 'pettine-legno', kind: 'flat', pos: [0.95, T, 1.52], w: 0.3, tilt: 25 },
  { id: 'pulmino-dakar', kind: 'stand', pos: [1.02, T, 1.24], w: 0.17 },

  // Borse appese
  { id: 'borsa-righe', kind: 'hang', pos: [1.55, 1.83, -0.82], w: 0.27, rod: 2.42, strap: '#8a5a37' },
  { id: 'borsa-rossa', kind: 'hang', pos: [1.9, 1.62, -0.78], w: 0.34, rod: 2.42, strap: '#7a2c1d' },
  { id: 'borsa-nera', kind: 'hang', pos: [2.27, 1.86, -0.82], w: 0.25, rod: 2.42, strap: '#2b1c14' },
  { id: 'borsa-marrone', kind: 'hang', pos: [2.62, 1.86, -0.8], w: 0.31, rod: 2.42, strap: '#3f2415' },
  { id: 'borsa-patchwork', kind: 'hang', pos: [2.93, 2.24, -0.84], w: 0.27, rod: 2.42, strap: '#8d6a48' },
  { id: 'berretto', kind: 'hang', pos: [3.18, 2.47, -0.76], w: 0.2 },
  // Tavolo incensi, bambole, portachiavi
  { id: 'dipinto-chignon', kind: 'wall', pos: [2.28, 1.0, -0.96], w: 0.52 },
  { id: 'bambole-tessuto', kind: 'stand', pos: [2.3, B, -0.52], w: 0.74 },
  { id: 'bambola-appesa', kind: 'stand', pos: [1.55, B + 0.14, -0.6], w: 0.22 },
  { id: 'incensi', kind: 'flat', pos: [1.7, B, 0.02], w: 0.62, tilt: 34 },
  { id: 'cartello-incensi', kind: 'stand', pos: [1.6, B, 0.07], w: 0.3 },
  { id: 'bracciali-scuri', kind: 'flat', pos: [2.45, B, -0.04], w: 0.36, tilt: 32 },
  { id: 'portachiavi', kind: 'flat', pos: [2.88, B, -0.2], w: 0.38, tilt: 30 },
  { id: 'cartello-tuareg', kind: 'stand', pos: [2.92, B, 0.08], w: 0.28 },

  // Tessuti
  { id: 'batik', kind: 'hang', pos: [-3.85, 2.24, -0.98], w: 0.98 },
  { id: 'telo-blu', kind: 'hang', pos: [-2.96, 2.24, -0.96], w: 0.68 },
  { id: 'dipinto-frutta', kind: 'stand', pos: [-3.45, F, -0.46], w: 0.46 },
  { id: 'stoffe', kind: 'flat', pos: [-3.86, F, 0.24], w: 0.74, tilt: 34 },
  { id: 'coperta', kind: 'flat', pos: [-3.04, F, 0.24], w: 0.74, tilt: 44 },
  { id: 'ventagli', kind: 'stand', pos: [-4.12, F, -0.3], w: 0.5 },

  // Gioielli: cesti sui tavoli bianchi
  { id: 'bracciali-turchese', kind: 'flat', pos: [3.82, J + 0.05, 0.52], w: 0.4, tilt: 8, rim: '#4fb3ab' },
  { id: 'bracciali-argento', kind: 'flat', pos: [4.3, J + 0.05, 0.4], w: 0.44, tilt: 8, rim: '#cdb891' },
  { id: 'bracciali-rosa', kind: 'flat', pos: [4.83, J + 0.05, 0.55], w: 0.52, tilt: 8, rim: '#b9496b' },
  { id: 'anelli-orecchini', kind: 'flat', pos: [5.33, J + 0.02, 0.55], w: 0.36, tilt: 4 },
];

/** Due pannelli bianchi fotografati dall'alto: ogni collana è cliccabile sul posto. */
export const BOARDS = [
  {
    id: 'tavola-collane',
    pos: [3.98, J + 0.006, 1.34] as Vec3,
    w: 0.9,
    items: ['collana-ambra', 'bracciali-rigidi', 'orecchini-pendenti', 'ciondoli-pesce', 'collana-disco-rosso'],
  },
  {
    id: 'tavola-pendenti',
    pos: [5.04, J + 0.006, 1.34] as Vec3,
    w: 1.08,
    items: ['pendenti-mano', 'collana-ventaglio', 'collana-conchiglia', 'pendente-rosso', 'collana-pietre'],
  },
];

export const ratio = (id: string) => ITEM_META[id].h / ITEM_META[id].w;

/** Gli oggetti adagiati hanno ora un volume proprio: basta una lieve inclinazione. */
export const effTilt = (tilt: number) => (tilt * 0.6 * Math.PI) / 180;

/** Posizione e misure, sul pannello, di un gioiello ritagliato dalla stessa foto. */
export function boardRegion(boardId: string, itemId: string) {
  const board = BOARDS.find((b) => b.id === boardId)!;
  const [bl, bt, br, bb] = ITEM_META[boardId].bbox;
  const [l, t, r, b] = ITEM_META[itemId].bbox;
  const scale = board.w / (br - bl);
  return {
    pos: [
      board.pos[0] + ((l + r) / 2 - (bl + br) / 2) * scale,
      board.pos[1] + 0.012,
      board.pos[2] + ((t + b) / 2 - (bt + bb) / 2) * scale,
    ] as Vec3,
    w: (r - l) * scale,
    d: (b - t) * scale,
  };
}

/** Centro e ingombro di ogni prodotto, per inquadrarlo. */
export function focusOf(id: string): { center: Vec3; size: number; flat: boolean } | null {
  const board = BOARDS.find((b) => b.items.includes(id));
  if (board) {
    const region = boardRegion(board.id, id);
    return { center: region.pos, size: Math.max(region.w, region.d), flat: true };
  }
  const item = PLACEMENTS.find((p) => p.id === id);
  if (!item) return null;
  const [x, y, z] = item.pos;
  if (item.kind === 'beads') return { center: [x, y - item.length / 2, z], size: item.length, flat: false };
  const h = item.w * ratio(id);
  const size = Math.max(item.w, h);
  if (item.kind === 'hang') return { center: [x, y - h / 2, z], size, flat: false };
  if (item.kind === 'flat') {
    const a = effTilt(item.tilt);
    return { center: [x, y + (h / 2) * Math.sin(a) + 0.03, z - (h / 2) * Math.cos(a)], size, flat: item.tilt < 34 };
  }
  return { center: [x, y + h / 2, z], size, flat: false };
}

export const ZONE_LABELS: { id: ZoneId; label: string; anchor: Vec3 }[] = [
  { id: 'tessuti', label: 'Tessuti e batik', anchor: [-3.45, 2.55, -0.9] },
  { id: 'scaffale', label: 'Lo scaffale', anchor: [-0.9, 3.12, -0.9] },
  { id: 'tavolo', label: 'Il tavolo grande', anchor: [-0.7, 0.55, 1.7] },
  { id: 'borse', label: 'Borse e incensi', anchor: [2.35, 2.75, -0.8] },
  { id: 'gioielli', label: 'Gioielli', anchor: [4.6, 1.35, 1.1] },
];
