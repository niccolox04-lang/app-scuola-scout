import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';

// Fan-Cam su Supabase Realtime: fotogrammi JPEG su un canale Broadcast privato.
// Niente registrazione, niente servizio esterno: la qualità è quella di un "video a scatti" (circa 1-2 fotogrammi al secondo).
export const FRAME_WIDTH = 480;
export const FRAME_INTERVAL_MS = 700;
const TARGET_BYTES = 45_000;
const MAX_BYTES = 180_000; // il canale accetta messaggi più grandi, ma restiamo ampiamente sotto il limite

export const topicFor = (matchId: string) => `fancam:${matchId}`;

// Regola la qualità JPEG per restare vicini alla dimensione obiettivo: reti lente ricevono fotogrammi più leggeri.
export function nextQuality(current: number, bytes: number): number {
  const next = bytes > TARGET_BYTES * 1.3 ? current - 0.08 : bytes < TARGET_BYTES * 0.5 ? current + 0.05 : current;
  return Math.min(0.8, Math.max(0.25, Math.round(next * 100) / 100));
}

export function frameBytes(dataUrl: string): number {
  return Math.floor((dataUrl.length - (dataUrl.indexOf(',') + 1)) * 0.75);
}

export interface Sender { stop: (notify?: boolean) => Promise<void> }

export async function startSending(client: SupabaseClient, matchId: string, video: HTMLVideoElement, onProblem: (text: string) => void): Promise<Sender> {
  const channel = client.channel(topicFor(matchId), { config: { private: true, broadcast: { self: false, ack: false } } });
  await new Promise<void>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('Connessione al canale non riuscita')), 10_000);
    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') { clearTimeout(t); resolve(); }
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') { clearTimeout(t); reject(new Error('Canale non autorizzato o non raggiungibile')); }
    });
  });
  const canvas = document.createElement('canvas');
  let quality = 0.5;
  let busy = false;
  const timer = setInterval(() => {
    if (busy || video.videoWidth === 0) return;
    busy = true;
    const h = Math.round((FRAME_WIDTH * video.videoHeight) / video.videoWidth);
    canvas.width = FRAME_WIDTH; canvas.height = h;
    canvas.getContext('2d')?.drawImage(video, 0, 0, FRAME_WIDTH, h);
    const data = canvas.toDataURL('image/jpeg', quality);
    const bytes = frameBytes(data);
    quality = nextQuality(quality, bytes);
    if (bytes > MAX_BYTES) { busy = false; return; }
    channel.send({ type: 'broadcast', event: 'frame', payload: { d: data } })
      .then((r) => { if (r !== 'ok') onProblem('Invio dei fotogrammi interrotto: controlla la connessione.'); })
      .catch(() => onProblem('Invio dei fotogrammi interrotto: controlla la connessione.'))
      .finally(() => { busy = false; });
  }, FRAME_INTERVAL_MS);
  return {
    async stop(notify = true) {
      clearInterval(timer);
      if (notify) await channel.send({ type: 'broadcast', event: 'stop', payload: {} }).catch(() => undefined);
      await client.removeChannel(channel);
    },
  };
}

export interface Viewer { close: () => Promise<void> }

export async function startViewing(client: SupabaseClient, matchId: string, onFrame: (dataUrl: string) => void, onStop: () => void, onError: (text: string) => void): Promise<Viewer> {
  const channel: RealtimeChannel = client.channel(topicFor(matchId), { config: { private: true } });
  channel
    .on('broadcast', { event: 'frame' }, (m) => {
      const d = (m.payload as { d?: unknown } | undefined)?.d;
      // Si accettano solo immagini JPEG in data URL: nient'altro finisce in un attributo src.
      if (typeof d === 'string' && d.startsWith('data:image/jpeg;base64,') && d.length < 400_000) onFrame(d);
    })
    .on('broadcast', { event: 'stop' }, () => onStop())
    .subscribe((status) => {
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') onError('Impossibile collegarsi alla diretta.');
    });
  return { close: async () => { await client.removeChannel(channel); } };
}

// Chi stoppa (staff) avvisa i canali PRIMA di cambiare lo stato: dopo, il canale non accetterebbe più messaggi.
export async function sendStop(client: SupabaseClient, matchId: string): Promise<void> {
  const channel = client.channel(topicFor(matchId), { config: { private: true } });
  try {
    await new Promise<void>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('timeout')), 4000);
      channel.subscribe((s) => { if (s === 'SUBSCRIBED') { clearTimeout(t); resolve(); } });
    });
    await channel.send({ type: 'broadcast', event: 'stop', payload: {} });
  } catch { /* lo stato nel database resta l'autorità: gli spettatori lo scoprono comunque */ }
  finally { await client.removeChannel(channel); }
}
