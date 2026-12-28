/** Matrice dei permessi: unica fonte per servizi e interfaccia. */
import type { Role } from "./types";

export type Permission =
  | "report.create"
  | "proposal.create"
  | "proposal.support"
  | "proposal.collaborate"
  | "content.flag"
  | "moderation.review"
  | "reports.group"
  | "flags.resolve"
  | "proposal.assign"
  | "initiative.manage"
  | "users.manage"
  | "audit.read";

const MATRIX: Record<Role, Permission[]> = {
  studente: ["report.create", "proposal.create", "proposal.support", "proposal.collaborate", "content.flag"],
  moderatore: ["moderation.review", "reports.group", "flags.resolve", "proposal.assign", "content.flag"],
  // Il referente agisce solo sulle proposte che gli sono assegnate (controllo nei servizi).
  referente: ["initiative.manage", "content.flag"],
  admin: ["moderation.review", "reports.group", "flags.resolve", "proposal.assign", "initiative.manage", "users.manage", "audit.read"],
};

export const can = (role: Role, p: Permission): boolean => MATRIX[role].includes(p);
export const isStaff = (role: Role): boolean => role !== "studente";
export const isModerator = (role: Role): boolean => role === "moderatore" || role === "admin";
