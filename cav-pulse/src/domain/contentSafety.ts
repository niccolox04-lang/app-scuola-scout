/**
 * Controlli euristici sul testo. NON stabiliscono se un contenuto è vero e non sostituiscono
 * la moderazione umana: bloccano i dati personali più evidenti e segnalano i casi dubbi.
 */

export interface SafetyFinding {
  code: "email" | "telefono" | "codice_fiscale" | "link" | "persona" | "classe" | "salute" | "menzione" | "emergenza";
  label: string;
  /** "blocco": il testo va corretto. "avviso": passa, ma chi modera viene avvisato. */
  severity: "blocco" | "avviso";
}

interface Rule {
  code: SafetyFinding["code"];
  label: string;
  re: RegExp;
  standard: "blocco" | "avviso";
  riservata: "blocco" | "avviso";
}

const RULES: Rule[] = [
  { code: "email", label: "un indirizzo email", re: /[a-z0-9._%+-]+\s?@\s?[a-z0-9.-]+\.[a-z]{2,}/i, standard: "blocco", riservata: "blocco" },
  { code: "telefono", label: "un numero di telefono", re: /(?:\+39[\s.-]?)?\b3\d{2}[\s.-]?\d{3}[\s.-]?\d{3,4}\b|\b0\d{1,3}[\s.-]?\d{6,8}\b/, standard: "blocco", riservata: "blocco" },
  { code: "codice_fiscale", label: "un codice fiscale", re: /\b[A-Z]{6}\d{2}[A-Z]\d{2}[A-Z]\d{3}[A-Z]\b/i, standard: "blocco", riservata: "blocco" },
  { code: "link", label: "un collegamento web", re: /\bhttps?:\/\/|\bwww\.[a-z0-9-]+\./i, standard: "blocco", riservata: "blocco" },
  { code: "menzione", label: "il nome di un profilo (@nome)", re: /(^|\s)@[a-z0-9_.]{3,}/i, standard: "blocco", riservata: "avviso" },
  {
    code: "persona",
    label: "il riferimento a una persona precisa",
    re: /\b(?:[Pp]rof(?:\.ssa|\.|essore|essoressa)?|[Ss]ignor[ae]?|[Cc]ompagn[oa]|[Bb]idell[oa]|[Pp]reside|[Vv]icepreside)\s+(?:[A-ZÀ-Ý]\.\s?)?[A-ZÀ-Ý][a-zà-ÿ']{2,}/,
    standard: "blocco",
    riservata: "avviso",
  },
  { code: "classe", label: "l'indicazione di una classe", re: /\b[1-5]\s?(?:ª|°|\^)\s?[A-I]\b|\b[1-5][A-I]\b|\b[Cc]lasse\s+[1-5]\s?[A-I]\b/, standard: "blocco", riservata: "avviso" },
  {
    code: "salute",
    label: "informazioni sulla salute di qualcuno",
    re: /\b(?:soffr[eo] di|(?:ha|ho) (?:una? |la |l')?(?:diagnosi|dislessia|depressione|anoressia|bulimia|epilessia|autismo|adhd|attacchi di panico)|certificat[oi] medic[oi]|(?:mia|sua) (?:diagnosi|malattia|terapia)|(?:in|segue) terapia|legge 104)\b/i,
    standard: "blocco",
    riservata: "avviso",
  },
  {
    code: "emergenza",
    label: "una possibile situazione di pericolo",
    re: /\b(?:suicid\w*|farmi del male|autolesion\w*|mi picchia\w*|violenz[ae] sessual\w*|minaccia di morte|ho paura per la mia vita)\b/i,
    standard: "blocco",
    riservata: "avviso",
  },
];

export function inspectText(text: string, visibility: "standard" | "riservata"): SafetyFinding[] {
  return RULES.filter((r) => r.re.test(text)).map((r) => ({ code: r.code, label: r.label, severity: r[visibility] }));
}

export function blockingMessage(findings: SafetyFinding[], visibility: "standard" | "riservata"): string | null {
  const blocked = findings.filter((f) => f.severity === "blocco");
  if (!blocked.length) return null;
  if (blocked.some((f) => f.code === "emergenza"))
    return "Sembra una situazione di pericolo. CAV-Pulse non è un canale di emergenza: parla subito con un adulto di fiducia o chiama il 112.";
  const what = blocked.map((f) => f.label).join(", ");
  const hint = visibility === "standard" && blocked.some((f) => ["persona", "classe", "salute"].includes(f.code))
    ? " Descrivi il problema senza identificare persone, oppure usa una segnalazione riservata."
    : " Rimuovilo e riprova.";
  return `Il testo sembra contenere ${what}.${hint}`;
}

/** Oscura i dati riconoscibili prima di qualunque elaborazione AI. */
export function redact(text: string): string {
  let out = text;
  for (const r of RULES) {
    if (r.code === "emergenza") continue;
    out = out.replace(new RegExp(r.re.source, r.re.flags.includes("g") ? r.re.flags : r.re.flags + "g"), "[omesso]");
  }
  return out;
}
