/**
 * Dati che SOLO la scuola può stabilire. Finché un campo è null, le pagine legali lo mostrano come "DA CONFERMARE"
 * e indicano che il testo è una bozza. Compilare questo file è l'unico passaggio tecnico necessario
 * dopo la decisione del titolare e la revisione del DPO. Nessun valore è inventato.
 */
export interface LegalConfig {
  controller: string | null;       // titolare del trattamento
  controllerContact: string | null;
  dpo: string | null;
  dpoContact: string | null;
  processors: string | null;       // responsabili / sub-responsabili e sedi dei dati
  legalBasis: string | null;       // base giuridica per la partecipazione
  minAge: string | null;           // regole per età e famiglie
  retentionNote: string | null;    // conferma dei tempi di conservazione
  securityContact: string | null;  // contatto per segnalare vulnerabilità e incidenti
  approvedOn: string | null;       // data di approvazione da parte della scuola
}
export const LEGAL: LegalConfig = {
  controller: null, controllerContact: null, dpo: null, dpoContact: null, processors: null,
  legalBasis: null, minAge: null, retentionNote: null, securityContact: null, approvedOn: null,
};
export const LEGAL_VERSION = "0.9 · 6 dicembre 2026";
export const isFinal = (c: LegalConfig = LEGAL) => Object.values(c).every((v) => v !== null);
