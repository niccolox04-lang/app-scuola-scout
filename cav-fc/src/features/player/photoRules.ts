// Regole pure per la fotografia del profilo. Il limite reale è nel bucket (JPEG, 1 MB);
// qui si valida il file in ingresso e si calcolano le dimensioni dopo il ridimensionamento.
export const ACCEPTED_INPUT_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const MAX_INPUT_BYTES = 10 * 1024 * 1024;
export const MAX_SIDE_PX = 800;
export const JPEG_QUALITY = 0.85;

export function validateInputFile(file: { type: string; size: number }): string | null {
  if (!(ACCEPTED_INPUT_TYPES as readonly string[]).includes(file.type)) {
    return 'Formato non supportato: usa JPEG, PNG o WebP.';
  }
  if (file.size <= 0) return 'Il file è vuoto.';
  if (file.size > MAX_INPUT_BYTES) return 'Il file supera i 10 MB.';
  return null;
}

// Riduce mantenendo le proporzioni, senza mai ingrandire.
export function fitWithin(width: number, height: number, maxSide: number): { width: number; height: number } {
  if (!(width > 0) || !(height > 0)) return { width: 0, height: 0 };
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

// Percorso nel bucket: {id giocatore}/{uuid}.jpg (deve coincidere con la policy del database)
export function photoObjectPath(playerId: string, uuid: string): string {
  return `${playerId}/${uuid}.jpg`;
}
