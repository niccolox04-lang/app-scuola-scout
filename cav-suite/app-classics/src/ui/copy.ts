import { toast } from "./fx";
// Copia negli appunti con conferma visibile (funziona anche su telefono).
export async function copyText(t: string) {
  try { await navigator.clipboard.writeText(t); toast("Copiato negli appunti", "ok"); }
  catch { toast("Copia non riuscita: seleziona il testo e copia a mano", "err"); }
}
