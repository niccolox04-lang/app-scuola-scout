/** Somiglianza deterministica tra testi italiani. Suggerisce soltanto: non unisce mai nulla da sé. */
import type { Category, Sede } from "./types";

const STOP = new Set(("a ad al alla alle allo agli ai anche ancora avere che chi ci come con cosa cui da dal dalla dalle dei del della delle dello di dove e ed è era essere fa fare gli ha hanno ho i il in io la le lo loro ma me mi molto ne nei nel nella nelle no non o ogni per perché più poi può quale quando quasi quella quelle quello questa queste questi questo se si sia siamo solo sono sopra spesso sta stata stato su sul sulla sulle tra tutti tutto un una uno viene volta noi nostro nostra sempre troppo senza serve servirebbe manca problema scuola studenti sarebbe").split(" "));

export function stem(word: string): string {
  let w = word.normalize("NFD").replace(/\p{M}/gu, "");
  if (w.length > 6) w = w.replace(/(mente|zione|zioni|ament[oi]|iment[oi])$/, "");
  if (w.length > 4) w = w.replace(/[aeiou]+$/, "");
  return w.replace(/h$/, "");
}

export function tokens(text: string): string[] {
  return (text.toLowerCase().match(/\p{L}{3,}/gu) ?? []).filter((w) => !STOP.has(w)).map(stem).filter((w) => w.length > 2);
}

export interface Comparable { id: string; title: string; description: string; category: Category; sede: Sede; topic: string }

function vector(item: Comparable): Map<string, number> {
  const v = new Map<string, number>();
  for (const t of tokens(item.title)) v.set(t, (v.get(t) ?? 0) + 2);
  for (const t of tokens(item.description)) v.set(t, (v.get(t) ?? 0) + 1);
  return v;
}

function cosine(a: Map<string, number>, b: Map<string, number>): number {
  let dot = 0, na = 0, nb = 0;
  for (const [k, x] of a) { na += x * x; dot += x * (b.get(k) ?? 0); }
  for (const x of b.values()) nb += x * x;
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

export interface Match { score: number; shared: string[]; warnings: string[] }

export function compare(a: Comparable, b: Comparable): Match {
  const va = vector(a), vb = vector(b);
  const text = cosine(va, vb);
  let score = text * 0.7;
  if (a.category === b.category) score += 0.1;
  if (a.topic === b.topic) score += 0.15;
  if (a.sede === b.sede) score += 0.05;
  const warnings: string[] = [];
  const bothPlaced = a.sede !== "non_pertinente" && b.sede !== "non_pertinente";
  if (bothPlaced && a.sede !== b.sede) { score -= 0.2; warnings.push("Sedi diverse: potrebbe trattarsi di situazioni differenti."); }
  if (a.category !== b.category) warnings.push("Categorie diverse.");
  // Senza parole in comune l'argomento da solo non basta.
  const sharedStems = [...va.keys()].filter((k) => vb.has(k));
  if (!sharedStems.length) score = Math.min(score, 0.2);
  const original = `${a.title} ${a.description}`.toLowerCase().match(/\p{L}{3,}/gu) ?? [];
  const shared = [...new Set(sharedStems.map((s) => original.find((w) => stem(w) === s) ?? s))].slice(0, 5);
  return { score: Math.max(0, Math.min(1, score)), shared, warnings };
}

export const SIMILARITY_THRESHOLD = 0.38;

export function findSimilar<T extends Comparable>(target: Comparable, pool: T[], limit = 5): { item: T; match: Match }[] {
  return pool
    .filter((i) => i.id !== target.id)
    .map((item) => ({ item, match: compare(target, item) }))
    .filter((r) => r.match.score >= SIMILARITY_THRESHOLD)
    .sort((x, y) => y.match.score - x.match.score)
    .slice(0, limit);
}

/** Propone gruppi in cui ogni elemento somiglia al capogruppo (niente catene A→B→C). */
export function suggestClusters<T extends Comparable>(items: T[]): { seed: T; members: { item: T; match: Match }[] }[] {
  const used = new Set<string>();
  const out: { seed: T; members: { item: T; match: Match }[] }[] = [];
  for (const seed of items) {
    if (used.has(seed.id)) continue;
    const members = findSimilar(seed, items.filter((i) => !used.has(i.id) && (i.sede === seed.sede || i.sede === "non_pertinente" || seed.sede === "non_pertinente")), 12);
    if (!members.length) continue;
    used.add(seed.id);
    members.forEach((m) => used.add(m.item.id));
    out.push({ seed, members });
  }
  return out;
}
