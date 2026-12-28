// "Dati verificati": se la domanda tocca contenuti scritti a mano e controllati, il chatbot li riceve come fonte certa.
import { tables } from "./grammar";
import ety from "./discover/etymology.json";
import authors from "./discover/authors.json";
const n = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export function ground(kind: "gramm" | "lett", q: string, lang: "grc" | "lat"): { text: string; labels: string[] } {
  const words = new Set(n(q).split(/[^a-zα-ω]+/).filter((w) => w.length > 2)), has = (x: string) => n(x).split(/[^a-zα-ω]+/).some((w) => w.length > 2 && words.has(w));
  const parts: string[] = [], labels: string[] = [];
  if (kind === "gramm") {
    for (const t of tables.filter((x) => x.lang === lang)) {
      if (parts.length >= 2) break;
      if (has(t.title) || t.cells.some((r) => r.some((c) => has(c)))) { parts.push(`Tabella "${t.title}": ` + t.rows.map((r, i) => `${r}: ${t.cols.map((c, j) => `${c}=${t.cells[i][j]}`).join(", ")}`).join(" | ") + (t.note ? ` (${t.note})` : "")); labels.push(`Tabella: ${t.title}`); }
    }
  } else {
    for (const a of authors.filter((x) => x.lang === lang)) if (has(a.name) && parts.length < 2) { parts.push(`${a.name} (${a.period}). ${a.bio} Opere: ${a.works.join(", ")}. Stile: ${a.style}`); labels.push(`Autore: ${a.name}`); }
    for (const e of ety) if (parts.length < 3 && (has(e.word) || e.parts.some((p) => has(p.form)) || e.family.some((f) => has(f)))) { parts.push(`Etimologia di "${e.word}" [${e.status}]: ${e.origin}; ${e.parts.map((p) => `${p.form} = ${p.gloss}`).join(", ")}. ${e.note}`); labels.push(`Etimologia: ${e.word}`); }
  }
  return { text: parts.length ? `\nDATI VERIFICATI (fonte certa: usali e non contraddirli):\n- ${parts.join("\n- ")}` : "", labels };
}
