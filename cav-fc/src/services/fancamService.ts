import type { SupabaseClient } from '@supabase/supabase-js';
import { rpc } from './rpc';

export type FancamState = 'off' | 'enabled' | 'live' | 'ended' | 'stopped';

export interface FancamStatus {
  public: boolean;
  state: FancamState;
  operator: boolean;
  accepted: boolean;
  can_manage: boolean;
  max_minutes: number | null;
  max_viewers: number | null;
  started_at: string | null;
  operator_name: string | null;
  authorization_note: string | null;
  viewers: number | null;
}

// La trasmissione usa solo Supabase Realtime (nessun servizio esterno): fotogrammi su un canale privato, mai salvati.
// Resta spenta finché un amministratore con secondo fattore non accende l'interruttore generale.
export const FANCAM_RULES_VERSION = '2026-12-06-v1';

export const fetchFancam = (c: SupabaseClient, match: string) => rpc<FancamStatus>(c, 'fancam_status', { p_match: match });
export const enableFancam = (c: SupabaseClient, match: string, nickname: string, note: string, minutes: number, viewers: number) =>
  rpc<void>(c, 'fancam_enable', { p_match: match, p_nickname: nickname, p_note: note, p_max_minutes: minutes, p_max_viewers: viewers });
export const acceptFancam = (c: SupabaseClient, match: string) => rpc<void>(c, 'fancam_accept', { p_match: match, p_version: FANCAM_RULES_VERSION });
export const startFancam = (c: SupabaseClient, match: string) => rpc<void>(c, 'fancam_start', { p_match: match });
export const stopFancam = (c: SupabaseClient, match: string, reason: string) => rpc<void>(c, 'fancam_stop', { p_match: match, p_reason: reason });
export const joinFancam = (c: SupabaseClient, match: string) => rpc<void>(c, 'fancam_join', { p_match: match });
export const reportFancam = (c: SupabaseClient, match: string, reason: string) => rpc<void>(c, 'fancam_report', { p_match: match, p_reason: reason });
export const setFancamPublic = (c: SupabaseClient, on: boolean, note: string) => rpc<void>(c, 'admin_set_fancam_public', { p_on: on, p_note: note });

// Controllo indicativo dell'inquadratura: quota di pixel verdi (prato) e luminosità media.
// Non può garantire che nell'immagine compaia solo il campo: serve solo a segnalare un'inquadratura palesemente sbagliata.
export function frameCheck(rgba: Uint8ClampedArray): { grass: number; brightness: number; warning: string | null } {
  let green = 0;
  let sum = 0;
  const pixels = rgba.length / 4;
  for (let i = 0; i < rgba.length; i += 4) {
    const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
    sum += (r + g + b) / 3;
    if (g > 50 && g > r * 1.1 && g > b * 1.1) green++;
  }
  const grass = pixels ? green / pixels : 0;
  const brightness = pixels ? sum / pixels : 0;
  const warning = brightness < 35 ? 'Immagine troppo buia.'
    : grass < 0.15 ? 'Si vede poco prato: inquadra il campo, non gli spalti.'
    : null;
  return { grass, brightness, warning };
}

export function connectionHint(c: { effectiveType?: string; downlink?: number } | undefined): { ok: boolean; text: string } {
  if (!c || (c.effectiveType === undefined && c.downlink === undefined)) {
    return { ok: true, text: 'Il browser non indica la qualità della rete: prova con un test prima della partita.' };
  }
  const slow = c.effectiveType === 'slow-2g' || c.effectiveType === '2g' || c.effectiveType === '3g' || (c.downlink ?? 10) < 2;
  return slow
    ? { ok: false, text: 'Rete lenta: per una diretta serve almeno circa 2 Mbit/s in invio stabili. Cerca copertura migliore o usa il Wi-Fi.' }
    : { ok: true, text: 'Rete apparentemente adeguata (è solo una stima).' };
}
