export type ErrorCode = "unauthenticated" | "forbidden" | "not_found" | "invalid" | "conflict" | "rate_limited" | "storage";

/** Errore con messaggio mostrabile all'utente: non contiene dettagli interni. */
export class AppError extends Error {
  constructor(public code: ErrorCode, message: string, public fields: Record<string, string> = {}) {
    super(message);
    this.name = "AppError";
  }
}

export const forbidden = (msg = "Non hai i permessi per questa operazione.") => new AppError("forbidden", msg);
export const notFound = (msg = "Contenuto non trovato o non disponibile.") => new AppError("not_found", msg);
export const invalid = (msg: string, fields: Record<string, string> = {}) => new AppError("invalid", msg, fields);
export const conflict = (msg: string) => new AppError("conflict", msg);

export function userMessage(e: unknown): string {
  return e instanceof AppError ? e.message : "Qualcosa è andato storto. Riprova tra poco.";
}
