/**
 * Configurazione. In questa fase esiste solo il provider "local".
 * L'integrazione Supabase è predisposta (supabase/migrations, docs/ARCHITETTURA.md) ma NON collegata.
 */
export type DataProvider = "local" | "supabase";

const env = (import.meta as { env?: Record<string, string | undefined> }).env ?? {};

export const CONFIG = {
  dataProvider: (env.VITE_DATA_PROVIDER === "supabase" ? "supabase" : "local") as DataProvider,
  sessionHours: 8,
  /** Soglia sotto la quale non si indica che un problema è segnalato da più persone. */
  anonymityThreshold: 5,
  /** Tempi PROVVISORI in giorni: da confermare con titolare e DPO. */
  retentionDays: { rejectedOrWithdrawn: 90, rateEvents: 2, auditLogs: 365 },
} as const;

/** Autenticazione. I valori sono tecnici e prudenti; il dominio email ammesso è una decisione della scuola. */
export const AUTH = {
  passwordIterations: 600_000,
  verifyTokenMinutes: 60 * 24,
  resetTokenMinutes: 30,
  pendingMfaMinutes: 10,
  loginMax: 5, loginWindowMs: 15 * 60_000,
  registerMax: 5, registerWindowMs: 60 * 60_000,
  resetMax: 3, resetWindowMs: 60 * 60_000,
  mfaMax: 6, mfaWindowMs: 10 * 60_000,
  /** Domini email ammessi alla registrazione. Vuoto = tutti. DA CONFERMARE con la scuola (es. dominio istituzionale). */
  allowedEmailDomains: [] as string[],
  issuer: "CAV-Pulse",
} as const;

export const LIMITS: Record<string, { max: number; windowMs: number }> = {
  "report.create": { max: 5, windowMs: 86_400_000 },
  "proposal.create": { max: 3, windowMs: 86_400_000 },
  "support.toggle": { max: 30, windowMs: 600_000 },
  "flag.create": { max: 10, windowMs: 86_400_000 },
  "collab.request": { max: 10, windowMs: 86_400_000 },
  "ai.use": { max: 20, windowMs: 3_600_000 },
};
