import type { SupabaseClient } from '@supabase/supabase-js';
import {
  JPEG_QUALITY, MAX_SIDE_PX, fitWithin, photoObjectPath, validateInputFile,
} from '../features/player/photoRules';

const BUCKET = 'player-photos';

// Ridimensiona e ricodifica in JPEG: riduce il peso e scarta i metadati (posizione GPS, data, dispositivo).
async function resizeToJpeg(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    const { width, height } = fitWithin(bitmap.width, bitmap.height, MAX_SIDE_PX);
    if (width === 0) throw new Error('Immagine non valida.');
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Elaborazione immagine non disponibile in questo browser.');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY));
    if (!blob) throw new Error('Conversione dell’immagine non riuscita.');
    return blob;
  } finally {
    bitmap.close();
  }
}

// public.get_my_photo_path()
export async function getMyPhotoPath(client: SupabaseClient): Promise<string | null> {
  const { data, error } = await client.rpc('get_my_photo_path');
  if (error) throw new Error(error.message);
  return typeof data === 'string' && data.length > 0 ? data : null;
}

// Carica nel bucket privato, poi registra il percorso nel profilo (public.set_my_photo_path).
// Se la registrazione fallisce il file appena caricato viene rimosso; la vecchia foto, se c'è, viene eliminata.
export async function uploadMyPhoto(client: SupabaseClient, playerId: string, file: File): Promise<string> {
  const invalid = validateInputFile(file);
  if (invalid) throw new Error(invalid);
  const blob = await resizeToJpeg(file);
  const path = photoObjectPath(playerId, crypto.randomUUID());

  const up = await client.storage.from(BUCKET).upload(path, blob, {
    contentType: 'image/jpeg', upsert: false, cacheControl: '3600',
  });
  if (up.error) throw new Error(up.error.message);

  const { data, error } = await client.rpc('set_my_photo_path', { p_path: path });
  if (error) {
    await client.storage.from(BUCKET).remove([path]);
    throw new Error(error.message);
  }
  if (typeof data === 'string' && data.length > 0) {
    await client.storage.from(BUCKET).remove([data]);
  }
  return path;
}

// public.clear_my_photo(): azzera il percorso nel profilo e cancella il file.
export async function removeMyPhoto(client: SupabaseClient): Promise<void> {
  const { data, error } = await client.rpc('clear_my_photo');
  if (error) throw new Error(error.message);
  if (typeof data === 'string' && data.length > 0) {
    const rm = await client.storage.from(BUCKET).remove([data]);
    if (rm.error) throw new Error(rm.error.message);
  }
}

// URL temporaneo: la policy del database lo concede solo al proprietario, allo staff
// o, per tutti, quando il profilo è pubblicato, autorizzato e con consenso alla foto.
export async function signedPhotoUrl(client: SupabaseClient, path: string, seconds = 600): Promise<string | null> {
  const { data, error } = await client.storage.from(BUCKET).createSignedUrl(path, seconds);
  if (error || !data) return null;
  return data.signedUrl;
}
