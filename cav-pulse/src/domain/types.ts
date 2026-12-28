/** Modello di dominio di CAV-Pulse. Rispecchia lo schema SQL in supabase/migrations. */

export const ROLES = ["studente", "moderatore", "referente", "admin"] as const;
export type Role = (typeof ROLES)[number];

export const CATEGORIES = [
  "ambienti",
  "attrezzature",
  "organizzazione",
  "attivita",
  "inclusione",
  "servizi",
  "altro",
] as const;
export type Category = (typeof CATEGORIES)[number];

/** Le sedi sono etichette configurabili: i nomi ufficiali vanno confermati con la scuola. */
export const SEDI = ["centrale", "succursale", "non_pertinente"] as const;
export type Sede = (typeof SEDI)[number];

export type Visibility = "standard" | "riservata";

export const REPORT_STATUSES = [
  "in_revisione",
  "pubblicata",
  "presa_in_carico",
  "risolta",
  "respinta",
  "nascosta",
  "ritirata",
] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

export const PROPOSAL_STATUSES = [
  "bozza",
  "raccolta_sostegno",
  "attesa_valutazione",
  "trasferita_referente",
  "in_valutazione",
  "approvata",
  "in_realizzazione",
  "realizzata",
  "non_realizzabile",
  "archiviata",
] as const;
export type ProposalStatus = (typeof PROPOSAL_STATUSES)[number];

export type ProposalKind = "individuale" | "collettiva" | "autorizzazione";
export type ModerationState = "non_inviata" | "in_revisione" | "approvata" | "respinta" | "nascosta";

export interface Profile {
  id: string;
  alias: string;
  role: Role;
  sede: Sede;
  active: boolean;
  /** ISO: fino a questa data l'account non può pubblicare né sostenere. */
  suspendedUntil: string | null;
  createdAt: string;
  demo: boolean;
}

export interface Report {
  id: string;
  /** Mai restituito alle altre persone: vedi services/views.ts */
  authorId: string;
  title: string;
  description: string;
  category: Category;
  sede: Sede;
  topic: string;
  visibility: Visibility;
  status: ReportStatus;
  groupId: string | null;
  imageId: string | null;
  imageApproved: boolean;
  /** Avvisi automatici per chi modera (non un giudizio di veridicità). */
  flags: string[];
  /** Messaggio della moderazione, visibile solo all'autore. */
  moderationNote: string | null;
  createdAt: string;
  updatedAt: string;
  demo: boolean;
}

export interface ReportImage {
  id: string;
  reportId: string;
  ownerId: string;
  mime: "image/jpeg" | "image/png" | "image/webp";
  dataUrl: string;
  createdAt: string;
}

export type GroupStatus = "aperto" | "in_proposta" | "risolto" | "archiviato";

export interface ReportGroup {
  id: string;
  title: string;
  summary: string;
  category: Category;
  sede: Sede;
  topic: string;
  status: GroupStatus;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  demo: boolean;
}

export interface Proposal {
  id: string;
  authorId: string;
  groupId: string | null;
  title: string;
  problem: string;
  solution: string;
  benefits: string;
  resources: string;
  difficulties: string;
  kind: ProposalKind;
  category: Category;
  sede: Sede;
  topic: string;
  status: ProposalStatus;
  moderation: ModerationState;
  moderationNote: string | null;
  wantsCollaborators: boolean;
  collaboratorSkills: string[];
  referentId: string | null;
  createdAt: string;
  updatedAt: string;
  demo: boolean;
}

export interface Support {
  id: string;
  proposalId: string;
  userId: string;
  createdAt: string;
}

export type InitiativeStage = "in_preparazione" | "in_corso" | "conclusa" | "sospesa";

export interface Initiative {
  id: string;
  proposalId: string;
  title: string;
  description: string;
  referentId: string;
  stage: InitiativeStage;
  outcome: string | null;
  createdAt: string;
  updatedAt: string;
  demo: boolean;
}

export type CollaborationStatus = "in_attesa" | "accettata" | "rifiutata" | "ritirata";

/** Collaborazione a scelte chiuse: nessun testo libero, nessuna messaggistica privata. */
export interface Membership {
  id: string;
  proposalId: string;
  userId: string;
  area: string;
  availability: string;
  status: CollaborationStatus;
  createdAt: string;
  updatedAt: string;
  demo: boolean;
}

export type TaskStatus = "da_fare" | "assegnata" | "completata";

export interface Task {
  id: string;
  initiativeId: string;
  title: string;
  status: TaskStatus;
  assigneeId: string | null;
  createdAt: string;
  updatedAt: string;
  demo: boolean;
}

export interface Update {
  id: string;
  proposalId: string;
  authorId: string;
  authorRole: Role;
  kind: "aggiornamento" | "risultato";
  title: string;
  body: string;
  createdAt: string;
  demo: boolean;
}

export interface StatusChange {
  id: string;
  targetType: "report" | "proposal" | "initiative";
  targetId: string;
  from: string | null;
  to: string;
  actorId: string;
  actorRole: Role;
  reason: string;
  createdAt: string;
  demo: boolean;
}

export const FLAG_REASONS = [
  "dati_personali",
  "attacco_a_persona",
  "falso_o_ingannevole",
  "spam",
  "contenuto_inappropriato",
] as const;
export type FlagReason = (typeof FLAG_REASONS)[number];

export interface AbuseFlag {
  id: string;
  targetType: "report" | "proposal";
  targetId: string;
  reporterId: string;
  reason: FlagReason;
  status: "aperta" | "accolta" | "respinta";
  resolvedBy: string | null;
  resolutionNote: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ModerationAction {
  id: string;
  actorId: string;
  targetType: "report" | "proposal" | "profile" | "flag" | "group";
  targetId: string;
  action: string;
  reason: string;
  createdAt: string;
}

export interface AuditEntry {
  id: string;
  actorId: string;
  actorRole: Role;
  action: string;
  targetType: string;
  targetId: string;
  detail: string;
  createdAt: string;
}

export interface RateEvent {
  id: string;
  userId: string;
  action: string;
  at: number;
}

export interface Database {
  version: number;
  profiles: Profile[];
  reports: Report[];
  reportImages: ReportImage[];
  reportGroups: ReportGroup[];
  proposals: Proposal[];
  supports: Support[];
  initiatives: Initiative[];
  memberships: Membership[];
  tasks: Task[];
  updates: Update[];
  statusHistory: StatusChange[];
  abuseFlags: AbuseFlag[];
  moderationActions: ModerationAction[];
  auditLogs: AuditEntry[];
  rateEvents: RateEvent[];
}
