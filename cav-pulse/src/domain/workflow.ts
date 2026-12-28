/** Macchina a stati delle proposte. La stessa tabella è replicata in SQL (pulse.transizioni). */
import type { Proposal, ProposalStatus, Role } from "./types";

type Who = "autore" | "moderatore" | "referente" | "admin";

export const TRANSITIONS: { from: ProposalStatus; to: ProposalStatus; who: Who[] }[] = [
  { from: "bozza", to: "raccolta_sostegno", who: ["autore"] },
  { from: "bozza", to: "archiviata", who: ["autore"] },
  { from: "raccolta_sostegno", to: "attesa_valutazione", who: ["moderatore", "admin"] },
  { from: "raccolta_sostegno", to: "archiviata", who: ["autore", "moderatore", "admin"] },
  { from: "attesa_valutazione", to: "trasferita_referente", who: ["moderatore", "admin"] },
  { from: "attesa_valutazione", to: "raccolta_sostegno", who: ["moderatore", "admin"] },
  { from: "attesa_valutazione", to: "archiviata", who: ["moderatore", "admin"] },
  { from: "trasferita_referente", to: "in_valutazione", who: ["referente", "admin"] },
  { from: "trasferita_referente", to: "attesa_valutazione", who: ["referente", "admin"] },
  { from: "in_valutazione", to: "approvata", who: ["referente", "admin"] },
  { from: "in_valutazione", to: "non_realizzabile", who: ["referente", "admin"] },
  { from: "approvata", to: "in_realizzazione", who: ["referente", "admin"] },
  { from: "approvata", to: "non_realizzabile", who: ["referente", "admin"] },
  { from: "in_realizzazione", to: "realizzata", who: ["referente", "admin"] },
  { from: "in_realizzazione", to: "non_realizzabile", who: ["referente", "admin"] },
  { from: "realizzata", to: "archiviata", who: ["moderatore", "admin"] },
  { from: "non_realizzabile", to: "archiviata", who: ["moderatore", "admin"] },
];

export function allowedTransitions(p: Pick<Proposal, "status" | "authorId" | "referentId">, actor: { id: string; role: Role }): ProposalStatus[] {
  const roles = new Set<Who>();
  if (p.authorId === actor.id && actor.role === "studente") roles.add("autore");
  if (actor.role === "moderatore") roles.add("moderatore");
  if (actor.role === "admin") roles.add("admin");
  if (actor.role === "referente" && p.referentId === actor.id) roles.add("referente");
  return TRANSITIONS.filter((t) => t.from === p.status && t.who.some((w) => roles.has(w))).map((t) => t.to);
}

export const SUPPORTABLE: ProposalStatus[] = ["raccolta_sostegno", "attesa_valutazione", "trasferita_referente", "in_valutazione"];
export const COLLABORABLE: ProposalStatus[] = ["raccolta_sostegno", "attesa_valutazione", "trasferita_referente", "in_valutazione", "approvata", "in_realizzazione"];

/** Percorso ideale, usato per la barra di avanzamento. */
export const MAIN_PATH: ProposalStatus[] = ["raccolta_sostegno", "attesa_valutazione", "trasferita_referente", "in_valutazione", "approvata", "in_realizzazione", "realizzata"];
