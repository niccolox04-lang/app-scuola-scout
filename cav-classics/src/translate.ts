import { askAI } from "./ai";
import type { Analysis, Lang } from "./store";
const LN: Record<Lang, string> = { grc: "greco antico", lat: "latino" };
function parse<T>(s: string): T | null { const a = s.indexOf("{"), b = s.lastIndexOf("}"); if (a < 0 || b < a) return null; try { return JSON.parse(s.slice(a, b + 1)) as T; } catch { return null; } }
const SYS = "Sei un filologo classico. Rispondi SOLO con un oggetto JSON valido, senza testo extra. Non inventare: se una forma è ambigua elenca le alternative in 'alternatives'; ometti i campi non pertinenti.";

export type AnRes = { error: string } | { analysis: Analysis; src: string };
export async function analyze(lang: Lang, text: string): Promise<AnRes> {
  const r = await askAI([{ role: "system", content: SYS }, { role: "user", content: `Testo in ${LN[lang]}:\n${text}\n\nJSON: {"translation":"traduzione italiana fedele","notes":"note su sintassi e costruzioni","words":[{"form":"","lemma":"","translation":"","pos":"","morph":"caso/genere/numero/tempo/modo/persona/diatesi se pertinenti","function":"funzione sintattica","alternatives":["altre analisi possibili"]}],"guide":[{"q":"domanda didattica","hint":"suggerimento senza svelare","answer":"risposta"}]} . 'words' deve seguire l'ordine del testo; 'guide' 3-5 domande (verbo principale, soggetto, casi, costruzioni).` }], "deep");
  if (!r.ok) return { error: r.error };
  const a = parse<Analysis>(r.text);
  return a && Array.isArray(a.words) ? ({ analysis: a, src: `${r.provider} · ${r.model}` }) : ({ error: "Risposta AI non interpretabile: riprova." });
}
export type Evaluation = { score: number; verdict: string; errors: { type: string; where: string; explain: string }[]; alternatives?: string[]; feedback: string };
export type EvRes = { error: string } | { ev: Evaluation; src: string };
export async function evaluate(lang: Lang, text: string, tr: string): Promise<EvRes> {
  const r = await askAI([{ role: "system", content: SYS }, { role: "user", content: `Originale (${LN[lang]}):\n${text}\n\nTraduzione dello studente:\n${tr}\n\nValuta il significato, non il confronto letterale: accetta traduzioni italiane diverse ma corrette. JSON: {"score":numero da 0 a 10,"verdict":"motivazione del voto","errors":[{"type":"morfologico|sintattico|lessicale|comprensione|italiano|omissione","where":"parte dell'originale","explain":""}],"alternatives":["traduzioni alternative corrette"],"feedback":"consigli"}` }], "deep");
  if (!r.ok) return { error: r.error };
  const e = parse<Evaluation>(r.text);
  return e && typeof e.score === "number" ? ({ ev: e, src: `${r.provider} · ${r.model}` }) : ({ error: "Risposta AI non interpretabile: riprova." });
}
