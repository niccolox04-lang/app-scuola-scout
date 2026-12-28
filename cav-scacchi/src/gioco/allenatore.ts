// Attività che l'allenatore può proporre, e il ripiego senza IA.
import { APERTURE, FINALI } from '../contenuti/repertorio.ts';
import { TEMI } from '../contenuti/temi.ts';
import { invoke } from '../lib/supabase.ts';
import type { Color } from '../lib/tipi.ts';
import { Chess } from 'chess.js';
import type { Stile } from './bot.ts';

export interface Attivita { id: string; n: string; to: string }
export const ATTIVITA: Attivita[] = [
  ...TEMI.map((t) => ({ id: t.id, n: t.n, to: `/palestra/tattiche?tema=${t.id}` })), ...APERTURE.map((a) => ({ id: `apertura-${a.id}`, n: a.n, to: `/palestra/aperture/${a.id}` })), ...FINALI.map((f) => ({ id: `gioco-finale-${f.id}`, n: f.n, to: `/palestra/finali/${f.id}` })),
  { id: 'assalto', n: 'Assalto', to: '/palestra/assalto' }, { id: 'ripasso', n: 'I tuoi errori', to: '/palestra/ripasso' }, { id: 'coordinate', n: 'Coordinate', to: '/palestra/coordinate' }, { id: 'partita-libera', n: 'Una partita', to: '/gioca/personaggi' },
];
export const attivita = (id: string) => ATTIVITA.find((a) => a.id === id);
export interface SuMisura { start: string; force: number; color: Color | 'r'; style: Stile; why: string }
export type Ia<T> = ({ available: true; provider: string } & T) | { available: false };
export const chiedi = <T,>(task: string, body: Record<string, unknown>) => invoke<Ia<T>>('coach', { task, ...body });

const PAROLE: [RegExp, string][] = [
  [/forchett/i, 'forchetta'], [/inchiod/i, 'inchiodatura'], [/infilat/i, 'infilata'], [/scopert/i, 'scoperta'], [/doppio scacco/i, 'doppio-scacco'], [/ultima traversa|fondo/i, 'ultima-traversa'], [/affogat/i, 'matto-affogato'], [/matto in (3|tre)/i, 'matto-in-3'], [/matto in (2|due)/i, 'matto-in-2'], [/matto con la donna/i, 'gioco-finale-donna'], [/matto con la torre/i, 'gioco-finale-torre'], [/matt[oi]/i, 'matto-in-1'],
  [/lucena|ponte/i, 'gioco-finale-lucena'], [/philidor/i, 'gioco-finale-philidor'], [/opposizion/i, 'gioco-finale-opposizione'], [/final\w* .*torr/i, 'finale-torre'], [/final\w* .*pedon|re e pedon/i, 'finale-pedoni'], [/final/i, 'gioco-finale-pedone'], [/promo[vz]/i, 'promozione'],
  [/italian/i, 'apertura-italiana'], [/spagnol|ruy/i, 'apertura-spagnola'], [/gambetto/i, 'apertura-donna'], [/londra/i, 'apertura-londra'], [/sicilian|najdorf/i, 'apertura-siciliana'], [/caro/i, 'apertura-caro'], [/frances/i, 'apertura-francese'], [/slava/i, 'apertura-slava'],
  [/sacrific/i, 'sacrificio'], [/attacc\w* .*re\b|arrocc/i, 'attacco-al-re'], [/difen|difes|sotto attacco/i, 'difesa'], [/perdo .*pezz|gratis|indifes|regal|svist/i, 'pezzo-indifeso'], [/trappol/i, 'pezzo-intrappolato'], [/zugzwang/i, 'zugzwang'], [/veloc|tempo|rapid/i, 'assalto'], [/coordinat|notazion/i, 'coordinate'],
];
/** Senza IA: riconosce le parole chiave della richiesta. */
export function interpreta(q: string, elo: number): SuMisura {
  const start = PAROLE.find(([r]) => r.test(q))?.[1] ?? 'partita-libera'; const n = q.match(/\b([4-9]\d\d|1\d{3}|2[0-4]\d\d)\b/);
  const force = n ? +n[1] : /facil|principiant|inizi/i.test(q) ? 500 : /difficil|fort[ei]|espert/i.test(q) ? elo + 350 : elo;
  return { start, force: Math.max(400, Math.min(2400, Math.round(force / 50) * 50)), color: /\bner[oi]\b/i.test(q) ? 'b' : /\bbianc/i.test(q) ? 'w' : 'r', style: /attacc|aggress/i.test(q) ? 'attacco' : /solid|difens|tranquill/i.test(q) ? 'solido' : 'equilibrato', why: start === 'partita-libera' ? 'Partita completa alla forza che hai chiesto.' : `Ho riconosciuto il tema «${attivita(start)!.n}» nella tua richiesta.` };
}
export function linkSuMisura(s: SuMisura): string {
  const base = `elo=${s.force}&stile=${s.style}`;
  if (s.start.startsWith('apertura-')) { const a = APERTURE.find((x) => `apertura-${x.id}` === s.start)!; const g = new Chess(); a.m.forEach(([m]) => g.move(m)); return `/gioca/solo?contro=su-misura&${base}&fen=${encodeURIComponent(g.fen())}&colore=${s.color === 'r' ? a.c : s.color}`; }
  if (s.start === 'partita-libera') return `/gioca/solo?contro=su-misura&${base}&colore=${s.color}`;
  return attivita(s.start)!.to;
}
/** Piano di 7 giorni senza IA: alterna i temi più deboli con partite, ripasso e finali. */
export function pianoBase(deboli: string[]): { id: string; why: string }[] {
  const d = [...deboli, 'pezzo-indifeso', 'forchetta', 'matto-in-2', 'inchiodatura'].filter((x, i, a) => a.indexOf(x) === i);
  return [{ id: d[0], why: 'Si parte dal tema dove sbagli di più.' }, { id: 'partita-libera', why: 'Gioca una partita intera e poi analizzala.' }, { id: d[1], why: 'Secondo tema da rinforzare.' }, { id: 'ripasso', why: 'Rivedi gli errori prima di dimenticarli.' }, { id: d[2], why: 'Ancora un colpo tattico da riconoscere al volo.' }, { id: 'gioco-finale-pedone', why: 'Un finale di base che decide tante partite.' }, { id: 'assalto', why: 'Chiudi la settimana con velocità e riflessi.' }];
}
