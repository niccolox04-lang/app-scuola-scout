// Firma del file (primi byte) per i formati comuni: un file rinominato .pdf ma non PDF viene rifiutato.
const FIRME: Record<string, number[][]> = {
  pdf: [[0x25, 0x50, 0x44, 0x46]],          // %PDF
  png: [[0x89, 0x50, 0x4e, 0x47]],          // .PNG
  jpg: [[0xff, 0xd8, 0xff]],
  jpeg: [[0xff, 0xd8, 0xff]],
  gif: [[0x47, 0x49, 0x46, 0x38]],          // GIF8
  webp: [[0x52, 0x49, 0x46, 0x46]],        // RIFF
};

export async function firmaCoerente(file: File): Promise<boolean> {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  const firme = FIRME[ext];
  if (!firme) return true; // per gli altri formati non esiste una firma da verificare
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  return firme.some((sig) => sig.every((b, i) => head[i] === b));
}
