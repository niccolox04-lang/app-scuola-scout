export type Tipo = "riassunto" | "schema" | "flashcard" | "quiz";
export type SchemaNode = { testo: string; figli: SchemaNode[] };
export type Schema = { titolo: string; nodi: SchemaNode[] };
export type QuizQ = { domanda: string; opzioni: string[]; corretta: number; spiegazione: string };

// Estrae il primo oggetto o array JSON dalla risposta del modello. Solo JSON.parse, mai eval.
export function extractJson(raw: string): unknown {
  const starts = [raw.indexOf("{"), raw.indexOf("[")].filter((i) => i >= 0);
  if (!starts.length) throw new Error("Risposta non valida: riprova");
  const start = Math.min(...starts);
  const close = raw[start] === "{" ? raw.lastIndexOf("}") : raw.lastIndexOf("]");
  if (close <= start) throw new Error("Risposta non valida: riprova");
  try {
    return JSON.parse(raw.slice(start, close + 1));
  } catch {
    throw new Error("Risposta non leggibile: riprova");
  }
}

const str = (v: unknown, max: number): string => (typeof v === "string" ? v.trim().slice(0, max) : "");

export function cleanRiassunto(raw: unknown): string {
  const t = str(raw, 4000);
  if (!t) throw new Error("Riassunto vuoto: riprova");
  return t;
}

// Schema ad albero: massimo 3 livelli e 25 nodi, solo testo
export function cleanSchema(raw: unknown): Schema {
  let count = 0;
  const walk = (arr: any, depth: number): SchemaNode[] => {
    if (!Array.isArray(arr) || depth > 3) return [];
    const out: SchemaNode[] = [];
    for (const n of arr) {
      if (count >= 25) break;
      const testo = str(n?.testo, 200);
      if (!testo) continue;
      count++;
      out.push({ testo, figli: walk(n?.figli, depth + 1) });
    }
    return out;
  };
  const obj: any = raw;
  const nodi = walk(obj?.nodi, 1);
  if (!nodi.length) throw new Error("Schema vuoto: riprova");
  return { titolo: str(obj?.titolo, 150) || "Schema", nodi };
}

export function cleanCards(raw: unknown): { domanda: string; risposta: string }[] {
  if (!Array.isArray(raw)) throw new Error("Flashcard non valide: riprova");
  const out = raw
    .map((x: any) => ({ domanda: str(x?.domanda, 500), risposta: str(x?.risposta, 1000) }))
    .filter((x) => x.domanda && x.risposta)
    .slice(0, 12);
  if (!out.length) throw new Error("Flashcard non valide: riprova");
  return out;
}

// Quiz a scelta multipla: 2-4 opzioni non vuote, indice corretto nel range
export function cleanQuiz(raw: unknown): QuizQ[] {
  if (!Array.isArray(raw)) throw new Error("Quiz non valido: riprova");
  const out: QuizQ[] = [];
  for (const q of raw as any[]) {
    const opz = Array.isArray(q?.opzioni) ? q.opzioni.slice(0, 4).map((o: unknown) => str(o, 200)) : [];
    const corretta = Number.isInteger(q?.corretta) ? q.corretta : -1;
    const domanda = str(q?.domanda, 400);
    if (!domanda || opz.length < 2 || opz.some((o: string) => !o) || corretta < 0 || corretta >= opz.length) continue;
    out.push({ domanda, opzioni: opz, corretta, spiegazione: str(q?.spiegazione, 400) });
  }
  if (!out.length) throw new Error("Quiz non valido: riprova");
  return out.slice(0, 8);
}
