// Controllo del corpo della richiesta AI, separato dall'ambiente per poterlo provare.
import { APPS } from "../_shared/http.ts";

// Il testo resta entro 60.000 caratteri; le foto (data URL) hanno un tetto a parte, altrimenti nessuna immagine passerebbe.
const MAX_TESTO = 60_000, MAX_MESSAGES = 10, MAX_CHARS = 12_000, MAX_IMMAGINI = 8, MAX_IMMAGINE = 3_500_000;
export const MAX_BODY = 10_000_000;

export type Richiesta = { app: string; messages: { role: string; content: any }[]; tier?: "fast" | "deep"; maxTokens: number; cache?: false };

export function leggiRichiesta(raw: string): { richiesta?: Richiesta; errore?: "bad_request" | "too_large" } {
  if (raw.length > MAX_BODY) return { errore: "too_large" };
  let body: any;
  try { body = JSON.parse(raw); } catch { return { errore: "bad_request" }; }
  const no = { errore: "bad_request" as const };
  if (!body || typeof body.app !== "string" || !APPS.includes(body.app)) return no;
  if (!Array.isArray(body.messages) || body.messages.length === 0 || body.messages.length > MAX_MESSAGES) return no;
  let immagini = 0, caratteriImmagini = 0;
  for (const m of body.messages) {
    if (!m || !["system", "user", "assistant"].includes(m.role)) return no;
    if (typeof m.content === "string") {
      if (m.content.length > MAX_CHARS) return no;
      continue;
    }
    // Contenuto a parti: un testo e fino a 8 immagini come data URL (es. foto di appunti)
    if (!Array.isArray(m.content) || m.content.length > MAX_IMMAGINI + 1) return no;
    for (const p of m.content) {
      if (p?.type === "text" && typeof p.text === "string" && p.text.length <= MAX_CHARS) continue;
      if (p?.type === "image_url" && typeof p.image_url?.url === "string"
          && p.image_url.url.startsWith("data:image/") && p.image_url.url.length <= MAX_IMMAGINE) {
        immagini++; caratteriImmagini += p.image_url.url.length;
        continue;
      }
      return no;
    }
  }
  if (immagini > MAX_IMMAGINI) return no;
  if (raw.length - caratteriImmagini > MAX_TESTO) return { errore: "too_large" };
  return {
    richiesta: {
      app: body.app,
      messages: body.messages,
      tier: body.tier === "fast" || body.tier === "deep" ? body.tier : undefined,
      maxTokens: Math.min(Math.max(Number(body.maxTokens) || 1000, 1), 2000),
      cache: body.cache === false ? false : undefined, // false: salta la cache (riprova dopo una risposta non valida)
    },
  };
}
