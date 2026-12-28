// supabase-js restituisce il QR già con il prefisso "data:", ma con l'SVG non codificato
// (i caratteri "#" troncherebbero l'immagine): si toglie il prefisso e si codifica una sola volta.
export function qrImageSrc(qr: string): string {
  const svg = qr.replace(/^data:image\/svg\+xml;[^,]*,/, '');
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}
