export type Cat = "morfologia" | "sintassi" | "lessico" | "grammatica";
export type Exercise =
  | { type: "mcq"; prompt: string; options: string[]; answer: number; cat: Cat; explain: string }
  | { type: "type"; prompt: string; answers: string[]; cat: Cat; explain: string };
export type Lesson = {
  id: string; lang: "grc" | "lat"; unit: string; unitOrder: number; order: number;
  generated?: boolean; title: string; theory: { heading: string; body: string }[]; exercises: Exercise[];
};
