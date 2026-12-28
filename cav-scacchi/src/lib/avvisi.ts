// Avvisi del browser quando tocca a te in una partita a giorni. Si accendono solo se li chiedi.
import { useEffect, useState } from 'react';
import { rpc } from './supabase.ts';

export type StatoAvvisi = 'attesa' | 'assenti' | 'negati' | 'spenti' | 'accesi';
const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const mezzo = async () => (('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window) ? (await navigator.serviceWorker.getRegistration()) ?? null : null);
const iscrizione = async () => (await mezzo())?.pushManager.getSubscription() ?? null;

export async function statoAvvisi(): Promise<StatoAvvisi> {
  const m = await mezzo(); if (!m) return 'assenti';
  if (Notification.permission === 'denied') return 'negati';
  return (await m.pushManager.getSubscription()) ? 'accesi' : 'spenti';
}
export async function accendiAvvisi(): Promise<StatoAvvisi> {
  if ((await Notification.requestPermission()) !== 'granted') return statoAvvisi();
  const m = await mezzo(); const k = await rpc<string | null>('push_key'); if (!m || !k) return 'assenti';
  const s = (await m.pushManager.getSubscription()) ?? await m.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(k) });
  try { await rpc('push_subscribe', { p_endpoint: s.endpoint }); } catch (e) { await s.unsubscribe(); throw e; }
  return 'accesi';
}
/** Si chiama anche quando esci: il telefono non deve ricevere avvisi di un altro account. */
export async function spegniAvvisi(): Promise<StatoAvvisi> {
  const s = await iscrizione(); if (s) { await rpc('push_unsubscribe', { p_endpoint: s.endpoint }).catch(() => {}); await s.unsubscribe(); }
  return statoAvvisi();
}
export function useAvvisi() {
  const [st, setSt] = useState<StatoAvvisi>('attesa');
  useEffect(() => { let on = true; const leggi = () => statoAvvisi().then((s) => on && setSt(s)).catch(() => on && setSt('assenti')); void leggi(); const t = setTimeout(leggi, 2500); return () => { on = false; clearTimeout(t); }; }, []);
  return [st, setSt] as const;
}
