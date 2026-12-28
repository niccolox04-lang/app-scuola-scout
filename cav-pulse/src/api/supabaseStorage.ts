/**
 * Adattatore Supabase Storage per le immagini delle segnalazioni. NON È COLLEGATO a nessun progetto: riceve un client già
 * costruito da fuori (nessuna credenziale qui) ed è provato solo con un client simulato.
 *
 * Regole:
 *  - bucket PRIVATO ("pulse-images"): mai URL pubblici né permanenti; si usano URL firmati a scadenza breve;
 *  - ogni file sta nella cartella dell'utente ("<id utente>/<uuid>.<ext>"): la policy SQL lo impone;
 *  - tipo e dimensione sono controllati qui (stesse regole dell'app) e di nuovo dal bucket;
 *  - un file mancante non è un errore dell'interfaccia: l'immagine semplicemente non compare.
 */
import { AppError } from "../domain/errors";
import { decodeDataUrl, MAX_STORED_BYTES, validateStoredImage, type ImageMime } from "../domain/images";
import type { SbError, SbResult } from "./supabaseApi";

export const IMAGE_BUCKET = "pulse-images";
/** Durata dell'URL firmato: abbastanza per caricare la pagina, non per condividerlo. */
export const SIGNED_URL_SECONDS = 120;
const EXT: Record<ImageMime, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/** Sottoinsieme del client Storage di @supabase/supabase-js usato da questo adattatore. */
export interface StorageBucketLike {
  upload(path: string, body: Uint8Array, opts: { contentType: string; upsert: boolean; cacheControl?: string }): PromiseLike<SbResult<{ path: string }>>;
  createSignedUrl(path: string, expiresIn: number): PromiseLike<SbResult<{ signedUrl: string }>>;
  remove(paths: string[]): PromiseLike<SbResult<unknown[]>>;
}
export interface StorageLike { from(bucket: string): StorageBucketLike }

const isMissing = (e: SbError | null) => !!e && (e.status === 404 || /not.?found|object not found|no such/i.test(e.message));

export interface UploadedImage { path: string; mime: ImageMime; bytes: number }

export class ImageStore {
  constructor(private storage: StorageLike | undefined) {}

  get available() { return !!this.storage; }
  private bucket() {
    if (!this.storage) throw new AppError("storage", "Il caricamento delle immagini non è configurato.");
    return this.storage.from(IMAGE_BUCKET);
  }

  /** Percorso sicuro: solo minuscole, cifre, trattini e la cartella dell'utente (corrisponde al vincolo CHECK di pulse.report_images). */
  pathFor(userId: string, mime: ImageMime, uuid: string): string {
    if (!/^[0-9a-f-]{36}$/.test(userId) || !/^[0-9a-f-]{36}$/.test(uuid)) throw new AppError("invalid", "Identificativo non valido.");
    return `${userId}/${uuid}.${EXT[mime]}`;
  }

  /** Valida (tipo reale, dimensione, niente metadati) e carica. Non crea mai upsert: un file esistente non si sovrascrive. */
  async upload(userId: string, dataUrl: string, uuid: string): Promise<UploadedImage> {
    const bucket = this.bucket();
    const img = validateStoredImage(dataUrl);
    const { bytes } = decodeDataUrl(dataUrl);
    if (bytes.length > MAX_STORED_BYTES) throw new AppError("invalid", "Immagine troppo grande.", { image: "L'immagine supera il limite." });
    const path = this.pathFor(userId, img.mime, uuid);
    const r = await bucket.upload(path, bytes, { contentType: img.mime, upsert: false, cacheControl: "0" });
    if (r.error) throw new AppError(r.error.status === 403 || r.error.code === "42501" ? "forbidden" : "storage", r.error.status === 403 ? "Non puoi caricare questa immagine." : "Caricamento dell'immagine non riuscito. Riprova.");
    return { path, mime: img.mime, bytes: bytes.length };
  }

  /** URL firmato a scadenza breve. Se il file non c'è più restituisce null (l'immagine non compare, nessun errore). */
  async signedUrl(path: string | null | undefined): Promise<string | null> {
    if (!path) return null;
    if (!this.storage) return null;
    const r = await this.bucket().createSignedUrl(path, SIGNED_URL_SECONDS);
    if (r.error) { if (isMissing(r.error) || r.error.status === 400 || r.error.status === 403) return null; throw new AppError("storage", "Impossibile aprire l'immagine."); }
    const url = r.data?.signedUrl;
    return typeof url === "string" && url.startsWith("https://") || typeof url === "string" && url.startsWith("http://localhost") ? url : null;
  }

  /** Rimozione: un file già assente va bene. Gli altri errori vengono segnalati, ma chi chiama decide se sono bloccanti. */
  async remove(path: string | null | undefined): Promise<void> {
    if (!path || !this.storage) return;
    const r = await this.bucket().remove([path]);
    if (r.error && !isMissing(r.error)) throw new AppError("storage", "Impossibile rimuovere l'immagine.");
  }
}
