// Logica di ricerca e filtro della Biblioteca: funzioni pure, provate da scripts/test-filtri.mts.
// Lavora solo sui materiali gia' letti dal database con le sue regole di accesso (RLS): non puo' mostrare altro.
import type { Material } from "./types";
import { kindOf, type Kind } from "./format";

export type Scope = "tutti" | "sezione" | "istituto" | "miei" | "preferiti";
export type Periodo = "" | "7" | "30" | "365";
export type Ordine = "recenti" | "voto" | "download";

export type Filtri = {
  scope: Scope;
  q: string;
  materia: string;
  tipo: "" | Kind;
  sezione: string;
  argomento: string;
  periodo: Periodo;
};

export const FILTRI_VUOTI: Filtri = { scope: "tutti", q: "", materia: "", tipo: "", sezione: "", argomento: "", periodo: "" };

// sezione = lettera A-H del profilo (nel database sezione e' una sola lettera; i materiali per tutto l'istituto hanno sezione nulla)
export type Contesto = { uid: string; favIds: ReadonlySet<string>; adesso: number; sezione?: string | null };

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// Parole della ricerca: tutte devono comparire (titolo, descrizione, tag, nome file, materia)
export function corrisponde(m: Material, f: Filtri, c: Contesto, escludi: keyof Filtri | "" = ""): boolean {
  if (escludi !== "scope") {
    if (f.scope === "preferiti" && !c.favIds.has(m.id)) return false;
    if (f.scope === "sezione" && (m.visibilita !== "classe" || (c.sezione ? m.sezione !== c.sezione : false))) return false;
    if (f.scope === "istituto" && m.visibilita !== "istituto") return false;
    if (f.scope === "miei" && m.owner_id !== c.uid) return false;
  }
  if (escludi !== "materia" && f.materia && m.materia !== f.materia) return false;
  if (escludi !== "tipo" && f.tipo && kindOf(m.mime, m.file_nome) !== f.tipo) return false;
  if (escludi !== "sezione" && f.sezione && (m.sezione ?? "") !== f.sezione) return false;
  if (escludi !== "argomento" && f.argomento && !(m.tag || []).includes(f.argomento)) return false;
  if (escludi !== "periodo" && f.periodo) {
    const t = Date.parse(m.created_at);
    if (!(t >= c.adesso - Number(f.periodo) * 86400000)) return false;
  }
  if (escludi !== "q" && f.q.trim()) {
    const hay = norm(`${m.titolo} ${m.descrizione} ${(m.tag || []).join(" ")} ${m.file_nome} ${m.materia}`);
    for (const w of norm(f.q).split(/\s+/).filter(Boolean)) if (!hay.includes(w)) return false;
  }
  return true;
}

export function filtra(items: Material[], f: Filtri, c: Contesto, ordine: Ordine): Material[] {
  const visti = new Set<string>();
  const list = items.filter((m) => { if (visti.has(m.id)) return false; visti.add(m.id); return corrisponde(m, f, c); });
  if (ordine === "voto") list.sort((a, b) => b.voto_medio - a.voto_medio || Date.parse(b.created_at) - Date.parse(a.created_at));
  else if (ordine === "download") list.sort((a, b) => b.download_count - a.download_count || Date.parse(b.created_at) - Date.parse(a.created_at));
  else list.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  // i materiali in evidenza restano in cima (ordinamento stabile)
  return list.sort((a, b) => Number(b.in_evidenza) - Number(a.in_evidenza));
}

// Conteggi per una faccetta: quanti risultati darebbe ogni valore, tenendo attivi tutti gli ALTRI filtri.
// Cosi' si puo' cambiare materia senza perdere tipo, sezione, testo ecc. e si vede subito cosa si trova.
export function conteggi(items: Material[], f: Filtri, c: Contesto, faccetta: "materia" | "tipo" | "sezione" | "argomento"): Map<string, number> {
  const out = new Map<string, number>();
  const visti = new Set<string>();
  for (const m of items) {
    if (visti.has(m.id)) continue;
    visti.add(m.id);
    if (!corrisponde(m, f, c, faccetta)) continue;
    const chiavi = faccetta === "materia" ? [m.materia]
      : faccetta === "tipo" ? [kindOf(m.mime, m.file_nome)]
      : faccetta === "sezione" ? (m.sezione ? [m.sezione] : [])
      : (m.tag || []);
    for (const k of new Set(chiavi)) out.set(k, (out.get(k) ?? 0) + 1);
  }
  return out;
}

export function filtriAttivi(f: Filtri): number {
  return (["materia", "tipo", "sezione", "argomento", "periodo"] as const).filter((k) => f[k]).length + (f.q.trim() ? 1 : 0);
}
