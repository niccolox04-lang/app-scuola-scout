export interface Tema { id: string; n: string; d: string; hint: string }
export const TEMI: Tema[] = [
  { id: 'matto-in-1', n: 'Matto in una mossa', d: 'Una sola mossa e la partita è finita.', hint: 'Guarda tutti gli scacchi, uno per uno: il re ha ancora una casa libera?' },
  { id: 'matto-in-2', n: 'Matto in due mosse', d: 'Una mossa che costringe, poi il matto.', hint: 'Parti dagli scacchi che lasciano una sola risposta.' },
  { id: 'matto-in-3', n: 'Matto in tre mosse', d: 'Tre mosse forzate fino al matto.', hint: 'Cerca una sequenza di scacchi e togli al re una casa alla volta.' },
  { id: 'ultima-traversa', n: 'Ultima traversa', d: 'Il re è chiuso dietro ai suoi pedoni e una torre entra sul fondo.', hint: 'Chi difende davvero la traversa di fondo?' },
  { id: 'matto-affogato', n: 'Matto affogato', d: 'Il cavallo dà matto a un re circondato dai suoi pezzi.', hint: 'Il re non ha case libere: ti serve solo uno scacco di cavallo.' },
  { id: 'attacco-al-re', n: 'Attacco al re', d: 'I pezzi puntano tutti verso il re avversario.', hint: 'Quale pezzo manca all\'attacco? Conta attaccanti e difensori vicino al re.' },
  { id: 'pezzo-indifeso', n: 'Pezzo indifeso', d: 'Un pezzo senza protezione si può prendere gratis.', hint: 'Controlla ogni pezzo avversario: chi lo difende?' },
  { id: 'forchetta', n: 'Forchetta', d: 'Un solo pezzo ne attacca due insieme: uno si salva, l\'altro no.', hint: 'Cerca una casa da cui un tuo pezzo colpisce due bersagli.' },
  { id: 'inchiodatura', n: 'Inchiodatura', d: 'Un pezzo non può muoversi perché dietro ne ha uno più prezioso.', hint: 'Quali pezzi avversari sono in fila davanti al re o alla donna?' },
  { id: 'infilata', n: 'Infilata', d: 'Attacchi un pezzo prezioso: quando si sposta, prendi quello dietro.', hint: 'Cerca due pezzi sulla stessa linea, con il più prezioso davanti.' },
  { id: 'scoperta', n: 'Attacco di scoperta', d: 'Muovi un pezzo e quello che stava dietro attacca.', hint: 'Quale tuo pezzo ne copre un altro? Spostandolo, cosa si apre?' },
  { id: 'doppio-scacco', n: 'Doppio scacco', d: 'Due pezzi danno scacco insieme: il re può solo muoversi.', hint: 'Con due scacchi non si può né coprire né catturare entrambi.' },
  { id: 'pezzo-intrappolato', n: 'Pezzo in trappola', d: 'Un pezzo senza case sicure è già perso.', hint: 'Quale pezzo avversario ha poche vie di fuga?' },
  { id: 'deviazione', n: 'Deviazione', d: 'Costringi un difensore ad abbandonare il suo compito.', hint: 'Quale pezzo avversario sta difendendo due cose insieme?' },
  { id: 'adescamento', n: 'Adescamento', d: 'Attiri un pezzo su una casa dove starà peggio.', hint: 'Dove vorresti che fosse il re o la donna avversaria? Offri qualcosa lì.' },
  { id: 'sacrificio', n: 'Sacrificio', d: 'Dai materiale per avere qualcosa di più grande.', hint: 'Non scartare una mossa solo perché perde un pezzo: calcola cosa viene dopo.' },
  { id: 'mossa-intermedia', n: 'Mossa intermedia', d: 'Prima di riprendere, una minaccia più urgente.', hint: 'Devi proprio riprendere subito? Cerca uno scacco prima.' },
  { id: 'raggi-x', n: 'Raggi X', d: 'Un pezzo agisce attraverso un altro sulla stessa linea.', hint: 'Cosa succede sulla linea se il pezzo in mezzo sparisce?' },
  { id: 'mossa-tranquilla', n: 'Mossa tranquilla', d: 'Niente scacchi né catture, ma una minaccia che non si può parare.', hint: 'La mossa forte non è sempre uno scacco: cosa vuoi minacciare?' },
  { id: 'difesa', n: 'Difesa', d: 'Trovi l\'unica mossa che tiene in piedi la posizione.', hint: 'Prima capisci cosa minaccia l\'avversario, poi cerca chi può fermarlo.' },
  { id: 'zugzwang', n: 'Zugzwang', d: 'L\'avversario è obbligato a muovere e ogni mossa peggiora tutto.', hint: 'Cerca una mossa di attesa che lasci all\'altro solo mosse cattive.' },
  { id: 'promozione', n: 'Promozione', d: 'Il pedone arriva in fondo e diventa donna, o altro.', hint: 'Quale pedone può correre? Chi lo può ancora fermare?' },
  { id: 'finale-pedoni', n: 'Finali di pedoni', d: 'Restano re e pedoni: conta ogni tempo.', hint: 'Nel finale il re è un pezzo forte: portalo avanti.' },
  { id: 'finale-torre', n: 'Finali di torre', d: 'I finali più frequenti: torri attive e pedoni passati.', hint: 'La torre sta bene dietro ai pedoni passati, tuoi e avversari.' },
];
export const tema = (id: string) => TEMI.find((t) => t.id === id);

/** [id, posizione, mosse, difficoltà]. La prima mossa è dell'avversario. */
export type Puzzle = [string, string, string, number];
const cache = new Map<string, Promise<Puzzle[]>>();
export function caricaTema(id: string): Promise<Puzzle[]> {
  let p = cache.get(id);
  if (!p) {
    p = fetch(`/dati/tattiche/${id}.json`).then((r) => { if (!r.ok) throw new Error('Esercizi non disponibili. Riprova.'); return r.json(); });
    p.catch(() => cache.delete(id));
    cache.set(id, p);
  }
  return p;
}
export const mescola = <T,>(a: T[], rnd = Math.random): T[] => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
/** Numeri casuali ripetibili: stesso seme, stessa sequenza (esercizio del giorno uguale per tutti). */
export function seme(s: string) { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => { h += 0x6d2b79f5; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export async function scegli(id: string, n: number, min: number, max: number, seen?: Set<string>, rnd = Math.random): Promise<Puzzle[]> {
  const all = await caricaTema(id); const mid = (min + max) / 2;
  const inBand = all.filter((p) => p[3] >= min && p[3] <= max);
  // se la fascia è povera si allarga alle difficoltà più vicine
  const pool = inBand.length >= n * 2 ? inBand : [...all].sort((a, b) => Math.abs(a[3] - mid) - Math.abs(b[3] - mid)).slice(0, Math.max(n * 3, 12));
  const fresh = seen ? pool.filter((p) => !seen.has(p[0])) : pool;
  return mescola(fresh.length >= n ? fresh : pool, rnd).slice(0, n).sort((a, b) => a[3] - b[3]);
}
