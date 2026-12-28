// Caricamento ed eliminazione passano solo dalla Edge Function `materiali-carica`.
import { ANON, FUNCTIONS_URL, supabase } from "./supabase";
import { chiamaFunzione } from "./funzione";

export type Scheda = { titolo: string; descrizione: string; materia: string; tag: string[]; visibilita: "classe" | "istituto" };

async function invia<T>(corpo: FormData | string): Promise<T> {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error("Sessione scaduta: accedi di nuovo dal sito principale.");
  return chiamaFunzione<T>(`${FUNCTIONS_URL}/materiali-carica`, data.session.access_token, ANON, corpo);
}

// File e scheda in un'unica operazione: se la scheda non viene salvata il server toglie il file
export function caricaMateriale(f: File, scheda: Scheda) {
  const fd = new FormData();
  fd.append("file", f);
  fd.append("scheda", JSON.stringify(scheda));
  return invia<{ id: string | null }>(fd);
}

export function eliminaMateriale(id: string) {
  return invia<{ eliminato: boolean; file_rimasti: number }>(JSON.stringify({ azione: "elimina", id }));
}
