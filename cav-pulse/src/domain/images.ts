import { invalid } from "./errors";

export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type ImageMime = (typeof IMAGE_TYPES)[number];
export const MAX_INPUT_BYTES = 4 * 1024 * 1024;
export const MAX_STORED_BYTES = 450 * 1024;

/** Riconosce il tipo reale dalla firma del file, ignorando nome ed estensione. */
export function sniffImage(bytes: Uint8Array): ImageMime | null {
  if (bytes.length < 12) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if ([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => bytes[i] === b)) return "image/png";
  const ascii = (a: number, b: number) => String.fromCharCode(...bytes.slice(a, b));
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  return null;
}

/** Cerca il blocco EXIF in un JPEG (può contenere posizione GPS e dati del dispositivo). */
export function hasExif(bytes: Uint8Array): boolean {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return false;
  let i = 2;
  while (i + 4 <= bytes.length && bytes[i] === 0xff) {
    const marker = bytes[i + 1];
    if (marker === 0xda) break;
    if (marker === 0xe1) return true;
    i += 2 + ((bytes[i + 2] << 8) | bytes[i + 3]);
  }
  return false;
}

export function decodeDataUrl(dataUrl: string): { mime: string; bytes: Uint8Array } {
  const m = /^data:([a-z/+.-]+);base64,([A-Za-z0-9+/]+=*)$/.exec(dataUrl);
  if (!m) throw invalid("Immagine non valida.", { image: "Formato non riconosciuto." });
  const bin = atob(m[2]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { mime: m[1], bytes };
}

/** Controllo lato "server": tipo dichiarato = firma reale, dimensione limitata, niente EXIF. */
export function validateStoredImage(dataUrl: string): { mime: ImageMime; dataUrl: string } {
  if (dataUrl.length > MAX_STORED_BYTES * 1.4 + 100) throw invalid("Immagine troppo grande.", { image: "L'immagine supera il limite." });
  const { mime, bytes } = decodeDataUrl(dataUrl);
  const real = sniffImage(bytes);
  if (!real || real !== mime) throw invalid("Immagine non valida.", { image: "Sono ammessi solo file JPEG, PNG o WebP autentici." });
  if (bytes.length > MAX_STORED_BYTES) throw invalid("Immagine troppo grande.", { image: "L'immagine supera il limite." });
  if (hasExif(bytes)) throw invalid("Immagine con metadati.", { image: "L'immagine contiene metadati: ricaricala dall'app." });
  return { mime: real, dataUrl };
}
