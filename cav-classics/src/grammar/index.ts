export type Table = { id: string; lang: "grc" | "lat"; group: "nome" | "verbo"; title: string; rows: string[]; cols: string[]; cells: string[][]; note: string };
const mods = import.meta.glob("./data/*.json", { eager: true, import: "default" }) as Record<string, Table>;
export const tables: Table[] = Object.values(mods).sort((a, b) => a.id.localeCompare(b.id));
