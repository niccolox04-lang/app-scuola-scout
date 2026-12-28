import meta from '../data/assets.json';

/** Tutti i percorsi sono relativi, così il sito funziona in qualunque cartella. */
const base = import.meta.env.BASE_URL;

export const photoUrl = (id: string) => `${base}img/photos/${id}.webp`;
export const thumbUrl = (id: string) => `${base}img/photos/${id}-t.webp`;
export const cardUrl = (id: string) => `${base}img/cards/${id}.webp`;
export const cutUrl = (id: string) => `${base}img/cut/${id}.webp`;
export const sceneUrl = (file: string) => `${base}img/scene/${file}`;

export interface ItemMeta {
  src: string;
  /** sinistra, alto, destra, basso in pixel sulla foto di origine */
  bbox: number[];
  w: number;
  h: number;
}

export const ITEM_META = meta.items as Record<string, ItemMeta>;
export const PHOTO_META = meta.photos as Record<string, { w: number; h: number }>;
export const PHOTO_IDS = Object.keys(PHOTO_META);
