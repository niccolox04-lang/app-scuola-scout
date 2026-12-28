import { askAI } from "../ai";
import type { Cat, Exercise, Lesson } from "./types";
import type { Slot } from "./syllabus";
const CATS: Cat[] = ["morfologia", "sintassi", "lessico", "grammatica"];
const ex = (e: any): Exercise | null => {
  if (typeof e?.prompt !== "string" || typeof e?.explain !== "string") return null;
  const cat: Cat = CATS.includes(e.cat) ? e.cat : "grammatica";
  if (e.type === "mcq" && Array.isArray(e.options) && e.options.length >= 2 && e.options.every((o: any) => typeof o === "string") && Number.isInteger(e.answer) && e.answer >= 0 && e.answer < e.options.length) return { type: "mcq", prompt: e.prompt, options: e.options, answer: e.answer, cat, explain: e.explain };
  if (e.type === "type" && Array.isArray(e.answers) && e.answers.length && e.answers.every((a: any) => typeof a === "string" && a.trim())) return { type: "type", prompt: e.prompt, answers: e.answers, cat, explain: e.explain };
  return null;
};
// Lezione generata dall'AI: validata nella forma, NON verificata nel contenuto (l'interfaccia lo dichiara).
export async function genLesson(slot: Slot): Promise<Lesson | { error: string }> {
  const L = slot.lang === "grc" ? "greco antico" : "latino";
  const r = await askAI([{ role: "system", content: "Sei un docente di lingue classiche per studenti italiani. Rispondi SOLO con JSON valido, senza testo extra. Usa solo forme e regole di cui sei certo; ogni esercizio deve avere una risposta univoca." },
    { role: "user", content: `Crea una lezione di ${L} sul tema «${slot.title}» (${slot.unit}). JSON: {"theory":[{"heading":"","body":"spiegazione breve con esempi"}],"exercises":[5 oggetti: {"type":"mcq","prompt":"","options":["","","",""],"answer":0,"cat":"morfologia|sintassi|lessico|grammatica","explain":""} oppure {"type":"type","prompt":"","answers":["forma accettata"],"cat":"","explain":""}]}. Almeno 2 esercizi 'type' e 3 'mcq'.` }], "deep", 1800);
  if (!r.ok) return { error: r.error };
  try {
    const a = r.text.indexOf("{"), b = r.text.lastIndexOf("}"), d = JSON.parse(r.text.slice(a, b + 1));
    const theory = (Array.isArray(d.theory) ? d.theory : []).filter((t: any) => typeof t?.heading === "string" && typeof t?.body === "string").slice(0, 3);
    const exercises = (Array.isArray(d.exercises) ? d.exercises : []).map(ex).filter((x: Exercise | null): x is Exercise => !!x).slice(0, 6);
    if (!theory.length || exercises.length < 4) return { error: "La lezione generata era incompleta: riprova." };
    return { id: slot.id, lang: slot.lang, unit: slot.unit, unitOrder: 0, order: 0, title: slot.title, theory, exercises, generated: true };
  } catch { return { error: "Risposta AI non interpretabile: riprova." }; }
}
