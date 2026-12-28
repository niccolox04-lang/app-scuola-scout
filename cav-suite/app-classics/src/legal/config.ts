// TITOLARE DEL TRATTAMENTO: da confermare con dirigenza e DPO (soluzione proposta: il Liceo Cavour).
// Non inserire qui il nome dello sviluppatore. I testi vivono solo in cav-hub e sono bozze.
export const CONTACT_EMAIL = "cav-study@proton.me";
export const SITE = "https://cav-classics.netlify.app";
// Pagine legali comuni: vivono solo sul sito principale CAV (cav-hub)
export const HUB_URL = "https://cav-hub.netlify.app";
export const LEGAL_URL = {
  privacy: `${HUB_URL}/informativa.html`,
  termini: `${HUB_URL}/termini.html`,
  cookie: `${HUB_URL}/cookie.html`,
  contatti: `${HUB_URL}/contatti.html`,
};
export const LEGAL_VERSION = "2026-11-23";

// Domini delle email istituzionali ammesse alla registrazione (es. "istruzione.it" o il dominio della scuola).
// Lasciato vuoto = nessun controllo. COMPILALO prima di aprire l'app agli studenti.
export const ALLOWED_EMAIL_DOMAINS: string[] = ["lcavour.it"];
