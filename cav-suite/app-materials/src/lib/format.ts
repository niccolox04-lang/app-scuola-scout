export const SEZIONI = ["A", "B", "C", "D", "E", "F", "G", "H"] as const;
export const CONSENSO_VERSIONE = "2026-11-24";
export const PASSWORD_MIN = 12;
export const CONTATTO_EMAIL = "cav-study@proton.me";
// Pagine legali comuni: vivono solo sul sito principale CAV
export const HUB_URL = "https://cav-hub.netlify.app";
export const LEGAL_URL = { privacy: `${HUB_URL}/informativa.html`, termini: `${HUB_URL}/termini.html` };

export const MATERIE = [
  "Italiano", "Latino", "Greco", "Storia", "Filosofia", "Matematica", "Fisica",
  "Scienze", "Storia dell'arte", "Inglese", "Altro",
];


export type Kind = "pdf" | "image" | "text" | "audio" | "video" | "office" | "archive" | "other";

export const KIND_LABEL: Record<Kind, string> = {
  pdf: "PDF",
  image: "Immagine",
  text: "Testo",
  audio: "Audio",
  video: "Video",
  office: "Documento",
  archive: "Archivio",
  other: "File",
};

const ext = (name: string) => name.split(".").pop()?.toLowerCase() ?? "";

// Solo queste estensioni sono "note". Il tipo MIME viene assegnato dall'estensione
// (non dal browser): un file .pdf con contenuto HTML non può quindi essere servito come HTML.
const EXT_MIME: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp",
  mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", m4a: "audio/mp4",
  mp4: "video/mp4", webm: "video/webm",
  txt: "text/plain", md: "text/markdown", csv: "text/csv",
};

// MIME da salvare nello storage: tutto ciò che non è in lista viene servito come download.
export function storageMime(file: { name: string }): string {
  return EXT_MIME[ext(file.name)] ?? "application/octet-stream";
}

const OFFICE_EXT = ["doc", "docx", "xls", "xlsx", "ppt", "pptx", "odt", "ods", "odp"];
const TEXT_EXT = ["txt", "md", "csv", "json", "tex", "log"];
const ARCHIVE_EXT = ["zip", "rar", "7z", "tar", "gz"];

// Tipo di anteprima: per i media e il PDF conta il MIME salvato; per il testo e i documenti conta l'estensione.
export function kindOf(mime: string, name: string): Kind {
  const e = ext(name);
  if (mime === "application/pdf") return "pdf";
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("audio/")) return "audio";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("text/") || TEXT_EXT.includes(e)) return "text";
  if (OFFICE_EXT.includes(e)) return "office";
  if (ARCHIVE_EXT.includes(e)) return "archive";
  return "other";
}

export function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString("it-IT", { day: "2-digit", month: "short", year: "numeric" });
}

// Nome file sicuro per lo storage (niente accenti, spazi o simboli)
export function safeName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .slice(-120);
}

// Quiz e verifica delle competenze: l'altra app del Cavour
export const CAV_ARENA_URL = "https://cav-arena-ucl4.netlify.app";
