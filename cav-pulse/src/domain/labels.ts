import type {
  Category, CollaborationStatus, FlagReason, GroupStatus, InitiativeStage, ModerationState,
  ProposalKind, ProposalStatus, ReportStatus, Role, Sede, TaskStatus,
} from "./types";

export const ROLE_LABEL: Record<Role, string> = {
  studente: "Studente",
  moderatore: "Moderatore",
  referente: "Referente di progetto",
  admin: "Amministratore",
};

export const CATEGORY_LABEL: Record<Category, string> = {
  ambienti: "Ambienti e spazi",
  attrezzature: "Attrezzature",
  organizzazione: "Organizzazione",
  attivita: "Attività scolastiche",
  inclusione: "Inclusione e accessibilità",
  servizi: "Esperienze e servizi",
  altro: "Altro",
};

export const SEDE_LABEL: Record<Sede, string> = {
  centrale: "Sede centrale",
  succursale: "Succursale",
  non_pertinente: "Non legata a una sede",
};

export const TOPICS: Record<Category, string[]> = {
  ambienti: ["Aule", "Riscaldamento e aria", "Bagni", "Spazi comuni", "Cortile"],
  attrezzature: ["Computer e rete", "Strumenti musicali", "Arredi", "Laboratori"],
  organizzazione: ["Orari", "Comunicazioni", "Verifiche e calendario", "Prenotazione spazi"],
  attivita: ["Musica e concerti", "Cultura classica", "Sport", "Uscite e progetti"],
  inclusione: ["Accessibilità fisica", "Strumenti di studio", "Partecipazione"],
  servizi: ["Distributori e ristoro", "Biblioteca", "Trasporti", "Studio pomeridiano"],
  altro: ["Altro"],
};

export const REPORT_STATUS_LABEL: Record<ReportStatus, string> = {
  in_revisione: "In revisione",
  pubblicata: "Pubblicata",
  presa_in_carico: "Presa in carico",
  risolta: "Risolta",
  respinta: "Non pubblicata",
  nascosta: "Nascosta",
  ritirata: "Ritirata",
};

export const PROPOSAL_STATUS_LABEL: Record<ProposalStatus, string> = {
  bozza: "Bozza",
  raccolta_sostegno: "Raccolta di sostegno",
  attesa_valutazione: "In attesa di valutazione",
  trasferita_referente: "Trasferita al referente",
  in_valutazione: "In valutazione",
  approvata: "Approvata",
  in_realizzazione: "In realizzazione",
  realizzata: "Realizzata",
  non_realizzabile: "Non realizzabile",
  archiviata: "Archiviata",
};

export const MODERATION_LABEL: Record<ModerationState, string> = {
  non_inviata: "Non inviata",
  in_revisione: "In revisione",
  approvata: "Pubblicata",
  respinta: "Da correggere",
  nascosta: "Nascosta",
};

export const KIND_LABEL: Record<ProposalKind, string> = {
  individuale: "Proposta individuale",
  collettiva: "Proposta collettiva",
  autorizzazione: "Richiede autorizzazione scolastica",
};

export const GROUP_STATUS_LABEL: Record<GroupStatus, string> = {
  aperto: "Problema aperto",
  in_proposta: "Ha una proposta",
  risolto: "Risolto",
  archiviato: "Archiviato",
};

export const STAGE_LABEL: Record<InitiativeStage, string> = {
  in_preparazione: "In preparazione",
  in_corso: "In corso",
  conclusa: "Conclusa",
  sospesa: "Sospesa",
};

export const COLLAB_LABEL: Record<CollaborationStatus, string> = {
  in_attesa: "In attesa",
  accettata: "Accettata",
  rifiutata: "Non accolta",
  ritirata: "Ritirata",
};

export const TASK_LABEL: Record<TaskStatus, string> = {
  da_fare: "Da fare",
  assegnata: "Presa in carico",
  completata: "Completata",
};

export const FLAG_LABEL: Record<FlagReason, string> = {
  dati_personali: "Contiene dati personali",
  attacco_a_persona: "Accusa o attacco a una persona",
  falso_o_ingannevole: "Ingannevole",
  spam: "Spam o ripetizione",
  contenuto_inappropriato: "Contenuto inappropriato",
};

export const COLLAB_AREAS = ["Organizzazione", "Ricerca di informazioni", "Grafica e comunicazione", "Attività pratiche", "Musica", "Competenze digitali"];
export const AVAILABILITY = ["Poche ore in tutto", "Circa 1 ora a settimana", "Più di 1 ora a settimana"];
