import type { Category, Variant } from './tipi.ts';

const IT: Record<string, string> = { K: 'R', Q: 'D', R: 'T', B: 'A', N: 'C' };
/** Notazione italiana: Nf3 diventa Cf3. */
export const it = (san: string) => san.replace(/[KQRBN]/g, (c) => IT[c]);
export const PEZZO: Record<string, string> = { p: 'pedone', n: 'cavallo', b: 'alfiere', r: 'torre', q: 'donna', k: 're' };
export const PEZZO_ART: Record<string, string> = { p: 'il pedone', n: 'il cavallo', b: "l'alfiere", r: 'la torre', q: 'la donna', k: 'il re' };

export const TEMPI: { tc: string; label: string; cat: Category; hint: string }[] = [
  { tc: '3+2', label: '3 + 2', cat: 'lampo', hint: 'circa 8 min' },
  { tc: '5+0', label: '5 min', cat: 'lampo', hint: 'circa 10 min' },
  { tc: '10+0', label: '10 min', cat: 'rapida', hint: 'circa 20 min' },
  { tc: '15+10', label: '15 + 10', cat: 'rapida', hint: 'circa 40 min' },
  { tc: '1g', label: '1 giorno', cat: 'giorni', hint: 'a mossa' },
  { tc: '3g', label: '3 giorni', cat: 'giorni', hint: 'a mossa' },
  { tc: '7g', label: '7 giorni', cat: 'giorni', hint: 'a mossa' },
];
export const tempo = (tc: string) => { const t = TEMPI.find((x) => x.tc === tc); return t ? (t.cat === 'giorni' ? `${t.label} a mossa` : t.label) : tc; };
export const CATEGORIE: Record<Category, string> = { lampo: 'Lampo', rapida: 'Rapida', giorni: 'A giorni', tattiche: 'Tattiche' };
export const VARIANTI: { id: Variant; n: string; d: string }[] = [
  { id: 'classica', n: 'Classica', d: 'Le regole di sempre' },
  { id: 'collina', n: 'Re della collina', d: 'Vinci anche portando il re in d4, e4, d5 o e5' },
  { id: 'tre-scacchi', n: 'Tre scacchi', d: 'Vinci anche dando scacco tre volte' },
  { id: 'pedoni', n: 'Guerra dei pedoni', d: 'Solo re e pedoni: conta chi promuove' },
  { id: 'cavalli', n: 'Cavalleria', d: 'Quattro cavalli a testa, nessun alfiere' },
];
export const variante = (v: Variant) => VARIANTI.find((x) => x.id === v)?.n ?? v;
export const MOTIVI: Record<string, string> = {
  matto: 'per scacco matto', collina: 'il re è arrivato in cima alla collina', 'tre-scacchi': 'per tre scacchi', stallo: 'per stallo', ripetizione: 'per ripetizione della posizione',
  materiale: 'per materiale insufficiente', cinquanta: 'per la regola delle 50 mosse', tempo: 'per tempo scaduto', 'tempo-patta': 'tempo scaduto, ma senza pezzi per dare matto', abbandono: 'per abbandono', accordo: "d'accordo", annullata: 'annullata prima di iniziare',
};
export const REAZIONI: Record<string, string> = { ciao: 'Ciao!', fortuna: 'Buona partita', bella: 'Bella mossa!', ops: 'Ops…', grazie: 'Grazie della partita', rivincita: 'Rivincita?' };

export function orologio(ms: number): string {
  const s = Math.max(0, ms) / 1000;
  if (s < 20) return `0:${s.toFixed(1).padStart(4, '0')}`;
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
}
export function durata(ms: number): string {
  const m = Math.max(0, Math.floor(ms / 60000));
  if (m >= 2880) return `${Math.floor(m / 1440)} giorni`;
  if (m >= 1440) return '1 giorno';
  if (m >= 120) return `${Math.floor(m / 60)} ore`;
  if (m >= 60) return '1 ora';
  return m <= 1 ? 'meno di 2 minuti' : `${m} minuti`;
}
export const quando = (iso: string) => new Date(iso).toLocaleString('it-IT', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export const plurale = (n: number, uno: string, tanti: string) => `${n} ${n === 1 ? uno : tanti}`;
export const maiuscola = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
