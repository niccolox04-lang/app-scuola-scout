// Data locale in formato AAAA-MM-GG (evita lo sfasamento del fuso orario)
export function ymd(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const g = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${g}`;
}

// Metodo a scatole: ricordata -> scatola successiva e intervallo più lungo; sbagliata -> scatola 1 e domani.
const GIORNI = [1, 2, 4, 8, 16];
export function scheduleAfter(scatola: number, correct: boolean): { scatola: number; prossima: string } {
  const nuova = correct ? Math.min(5, scatola + 1) : 1;
  const giorni = correct ? GIORNI[nuova - 1] : 1;
  const d = new Date();
  d.setDate(d.getDate() + giorni);
  return { scatola: nuova, prossima: ymd(d) };
}

// Estrae l'array JSON dalla risposta del modello e lo valida. Mai eseguito: solo JSON.parse.
export function parseCards(raw: string): { domanda: string; risposta: string }[] {
  const start = raw.indexOf("[");
  const end = raw.lastIndexOf("]");
  if (start < 0 || end <= start) throw new Error("Risposta non valida: riprova");
  let data: unknown;
  try {
    data = JSON.parse(raw.slice(start, end + 1));
  } catch {
    throw new Error("Risposta non leggibile: riprova");
  }
  if (!Array.isArray(data)) throw new Error("Risposta non valida: riprova");
  return data
    .filter((x: any) => typeof x?.domanda === "string" && typeof x?.risposta === "string")
    .map((x: any) => ({
      domanda: x.domanda.trim().slice(0, 500),
      risposta: x.risposta.trim().slice(0, 1000),
    }))
    .filter((x) => x.domanda && x.risposta)
    .slice(0, 12);
}
