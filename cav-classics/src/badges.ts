import type { State } from "./store";
// Medaglie: [nome, come si ottiene, ottenuta?, icona]
export function badges(s: State) {
  const best = Object.values(s.done).some((d) => d.total > 0 && d.correct === d.total), tot = s.xp.lat + s.xp.grc;
  return [
    ["Primo passo", "completa una lezione", Object.keys(s.done).length >= 1, "check"],
    ["Studioso", "completa 3 lezioni", Object.keys(s.done).length >= 3, "book"],
    ["Perfetto", "una lezione senza errori", best, "star"],
    ["Lessicografo", "10 parole nel vocabolario", s.vocab.length >= 10, "spark"],
    ["Traduttore", "salva una versione", s.library.length >= 1, "lang"],
    ["Costanza", "streak di 3 giorni", (s.streak ?? 0) >= 3, "flame"],
    ["Settimana", "streak di 7 giorni", (s.streak ?? 0) >= 7, "flame"],
    ["Esaminato", "svolgi una verifica", (s.exams?.length ?? 0) >= 1, "target"],
    ["Bilingue", "XP in latino e in greco", s.xp.lat > 0 && s.xp.grc > 0, "compass"],
    ["Centurione", "100 XP in totale", tot >= 100, "trophy"],
  ] as const;
}
