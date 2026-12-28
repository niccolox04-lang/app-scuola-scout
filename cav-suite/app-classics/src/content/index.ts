import type { Lesson } from "./types";
// Ogni file JSON in ./data viene caricato automaticamente: aggiungere lezioni = aggiungere file.
const mods = import.meta.glob("./data/*.json", { eager: true, import: "default" }) as Record<string, Lesson>;
export const lessons: Lesson[] = Object.values(mods).sort((a, b) => a.unitOrder - b.unitOrder || a.order - b.order);
export const byLang = (l: "grc" | "lat") => lessons.filter((x) => x.lang === l);

import { SYLLABUS, type Slot } from "./syllabus";
export type SlotView = { slot: Slot; lesson: Lesson | null; generated: boolean };
// Percorso completo: lezione scritta (verificata) > lezione generata e salvata dall'utente > ancora da generare.
export const slotsFor = (lang: "grc" | "lat", gen: Record<string, Lesson> = {}): SlotView[] => SYLLABUS.filter((x) => x.lang === lang).map((slot) => {
  const st = lessons.find((l) => l.id === slot.id), g = gen[slot.id];
  return { slot, lesson: st ?? g ?? null, generated: !st && !!g };
});
export { SYLLABUS };
