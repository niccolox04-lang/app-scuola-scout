// Esercitazioni generate DALLE TABELLE VERIFICATE del Grammar Lab: nessuna forma inventata.
// Ogni tabella produce più esercitazioni (tutte le forme, metà, singole righe, singole colonne).
import { tables } from "../grammar";
import type { Exercise, Lesson } from "../content/types";

export type ExSet = { id: string; lang: "grc" | "lat"; title: string; table: string; rows: number[]; cols: number[] };

export function buildSets(lang: "grc" | "lat"): ExSet[] {
  const out: ExSet[] = [];
  for (const t of tables.filter((x) => x.lang === lang)) {
    const R = t.rows.map((_, i) => i), C = t.cols.map((_, i) => i);
    const add = (label: string, rows: number[], cols: number[]) => {
      if (!rows.length || !cols.length) return;
      out.push({ id: `ex-${lang}-${t.id}-${String(out.length + 1).padStart(2, "0")}`, lang, title: `${t.title} · ${label}`, table: t.id, rows, cols });
    };
    add("tutte le forme", R, C);
    if (C.length > 1) { const h = Math.ceil(C.length / 2); add("prima metà delle colonne", R, C.slice(0, h)); add("seconda metà delle colonne", R, C.slice(h)); }
    if (R.length > 2) { const h = Math.ceil(R.length / 2); add("prime righe", R.slice(0, h), C); add("ultime righe", R.slice(h), C); }
    R.forEach((r) => add(`solo «${t.rows[r]}»`, [r], C));
    if (R.length > 1) C.forEach((c) => add(`solo «${t.cols[c]}»`, R, [c]));
  }
  return out;
}

const variants = (cell: string) => {
  const base = cell.trim(), noParen = base.replace(/\(.*?\)/g, "").trim();
  return [...new Set([base, noParen].filter(Boolean))];
};

export function toLesson(set: ExSet): Lesson {
  const t = tables.find((x) => x.id === set.table)!;
  const exercises: Exercise[] = [];
  for (const r of set.rows) for (const c of set.cols) {
    exercises.push({ type: "type", cat: "morfologia", prompt: `${t.title}: forma di «${t.rows[r]}», ${t.cols[c]}?`, answers: variants(t.cells[r][c]), explain: `Forma corretta: ${t.cells[r][c]}.` });
  }
  return { id: set.id, lang: set.lang, unit: "Esercitazioni", unitOrder: 0, order: 0, title: set.title,
    theory: [{ heading: "Come funziona", body: "Scrivi la forma richiesta. Il controllo ignora accenti e macron. Le forme vengono dalle tabelle verificate del Grammar Lab: se un dato ti sembra diverso dal manuale, segnalalo." }], exercises };
}
