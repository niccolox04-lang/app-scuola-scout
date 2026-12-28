import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { acceptFancam, connectionHint, enableFancam, fetchFancam, frameCheck, joinFancam, reportFancam, startFancam, stopFancam,
  type FancamStatus } from '../../services/fancamService';
import { sendStop, startSending, startViewing, type Sender } from './transport';
import './fancam.css';

const STATE_LABEL: Record<string, string> = { off: 'Non abilitata', enabled: 'Pronta', live: 'IN DIRETTA', ended: 'Conclusa', stopped: 'Interrotta' };

export function FanCamPanel({ client, matchId }: { client: SupabaseClient; matchId: string }) {
  const [s, setS] = useState<FancamStatus | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => fetchFancam(client, matchId).then(setS)
    .catch((e: unknown) => setMsg({ ok: false, text: e instanceof Error ? e.message : 'Errore' })), [client, matchId]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (s?.state !== 'live') return;
    const t = setInterval(() => { void load(); }, 8_000);
    return () => clearInterval(t);
  }, [s?.state, load]);

  async function act(action: () => Promise<unknown>, ok?: string) {
    setBusy(true);
    setMsg(null);
    try {
      await action();
      if (ok) setMsg({ ok: true, text: ok });
      await load();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Operazione non riuscita' });
    } finally {
      setBusy(false);
    }
  }

  if (!s) return <div className="ml-skeleton" aria-busy="true" aria-label="Caricamento Fan-Cam" />;

  return (
    <section className="fc-wrap" aria-labelledby="fc-title">
      <header className="fc-head">
        <h2 id="fc-title" className="md-sub">Fan-Cam</h2>
        <span className={`fc-state is-${s.state}`}>{STATE_LABEL[s.state]}</span>
      </header>

      {!s.public && (
        <p className="fc-note">Le dirette non sono ancora attive: manca l’autorizzazione della scuola, che un amministratore deve registrare. Chi è stato scelto può solo provare l’inquadratura, senza che nulla venga trasmesso.</p>
      )}

      {s.state === 'live' && !s.operator && (
        <Player client={client} matchId={matchId} s={s} busy={busy} onEnded={load}
          onReport={(r) => act(() => reportFancam(client, matchId, r), 'Segnalazione inviata allo staff.')} />
      )}
      {s.state === 'live' && s.operator && <Broadcasting client={client} matchId={matchId} onEnded={load} />}
      {s.state === 'off' && <p className="ml-empty">Per questa partita non è prevista una diretta.</p>}
      {(s.state === 'ended' || s.state === 'stopped') && <p className="ml-empty">La diretta è terminata. Non viene registrata né conservata.</p>}

      {s.operator && s.state === 'enabled' && (
        <Operator s={s} busy={busy} loadOk={s.public}
          onAccept={() => act(() => acceptFancam(client, matchId), 'Regole accettate.')}
          onStart={() => act(() => startFancam(client, matchId))} />
      )}
      {(s.operator || s.can_manage) && s.state === 'live' && (
        <button type="button" className="fc-stop" disabled={busy}
          onClick={() => act(async () => { if (!s.operator) await sendStop(client, matchId); await stopFancam(client, matchId, s.operator ? 'Fine diretta' : 'Interrotta dallo staff'); }, 'Diretta interrotta.')}>
          INTERROMPI SUBITO
        </button>
      )}
      {s.can_manage && <StaffBox s={s} busy={busy} onEnable={(n, note, m, v) => act(() => enableFancam(client, matchId, n, note, m, v), 'Diretta abilitata: l’operatore riceve un avviso.')} />}
      {s.can_manage && s.state === 'enabled' && (
        <button type="button" className="sp-close is-danger" disabled={busy} onClick={() => act(() => stopFancam(client, matchId, 'Revocata dallo staff'), 'Abilitazione revocata.')}>Revoca l’abilitazione</button>
      )}
      {msg && <p role={msg.ok ? 'status' : 'alert'} className={msg.ok ? 'sp-ok' : 'sp-error'}>{msg.text}</p>}
    </section>
  );
}

function ReportForm({ busy, onSend }: { busy: boolean; onSend: (reason: string) => void }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  if (!open) return <button type="button" className="sp-close is-danger" onClick={() => setOpen(true)}>Segnala la diretta</button>;
  return (
    <form className="fc-report" onSubmit={(e: FormEvent) => { e.preventDefault(); onSend(reason); setOpen(false); }}>
      <input className="sp-input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Cosa non va? (min. 3 caratteri)" maxLength={300} aria-label="Motivo della segnalazione" />
      <button type="submit" className="sp-close is-danger" disabled={busy || reason.trim().length < 3}>Invia</button>
    </form>
  );
}

function StaffBox({ s, busy, onEnable }: { s: FancamStatus; busy: boolean; onEnable: (nick: string, note: string, minutes: number, viewers: number) => void }) {
  const [nick, setNick] = useState('');
  const [note, setNote] = useState('');
  const [minutes, setMinutes] = useState(100);
  const [viewers, setViewers] = useState(60);
  return (
    <form className="fc-staff" onSubmit={(e: FormEvent) => { e.preventDefault(); onEnable(nick, note, minutes, viewers); }}>
      <h3 className="md-sub">Staff · abilita la diretta</h3>
      {s.operator_name && <p className="fc-note">Operatore attuale: {s.operator_name}. {s.viewers !== null && `Spettatori: ${s.viewers}.`}</p>}
      {s.authorization_note && <p className="fc-note">Autorizzazioni dichiarate: {s.authorization_note}</p>}
      {!s.public && <p className="fc-note">Interruttore pubblico spento: serve un amministratore con secondo fattore.</p>}
      <input className="sp-input" value={nick} onChange={(e) => setNick(e.target.value)} placeholder="Nickname dell’operatore" aria-label="Nickname operatore" />
      <input className="sp-input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Autorizzazioni raccolte (es. liberatorie squadre e scuola)" maxLength={300} aria-label="Autorizzazioni raccolte" />
      <div className="sp-row">
        <label>Minuti max<input className="sp-input" type="number" min={10} max={180} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} /></label>
        <label>Spettatori max<input className="sp-input" type="number" min={1} max={500} value={viewers} onChange={(e) => setViewers(Number(e.target.value))} /></label>
      </div>
      <button type="submit" className="sp-submit" disabled={busy || !nick.trim() || note.trim().length < 10}>ABILITA</button>
    </form>
  );
}

function Player({ client, matchId, s, busy, onEnded, onReport }: {
  client: import('@supabase/supabase-js').SupabaseClient; matchId: string; s: FancamStatus; busy: boolean; onEnded: () => void; onReport: (r: string) => void;
}) {
  const [frame, setFrame] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [joined, setJoined] = useState(false);
  useEffect(() => {
    if (!joined) return;
    let closed = false;
    let viewer: { close: () => Promise<void> } | null = null;
    const renew = () => joinFancam(client, matchId).catch((e: unknown) => { setError(e instanceof Error ? e.message : 'Diretta non disponibile'); onEnded(); });
    void startViewing(client, matchId, setFrame, onEnded, setError).then((v) => { if (closed) void v.close(); else viewer = v; });
    const t = setInterval(() => { void renew(); }, 30_000);
    return () => { closed = true; clearInterval(t); void viewer?.close(); };
  }, [joined, client, matchId, onEnded]);

  async function enter() {
    setError(null);
    try { await joinFancam(client, matchId); setJoined(true); }
    catch (e) { setError(e instanceof Error ? e.message : 'Non riesco a entrare nella diretta'); }
  }
  return (
    <div className="fc-player">
      {frame ? <img className="fc-video" src={frame} alt="Diretta dal campo" /> : <p>{joined ? 'In attesa dei fotogrammi…' : 'La diretta è in corso.'}</p>}
      {s.max_minutes && <small>Durata massima {s.max_minutes} minuti · {s.max_viewers} spettatori al massimo · video a scatti, senza audio</small>}
      <div className="fc-actions">
        {!joined && <button type="button" className="sp-submit" disabled={busy} onClick={() => void enter()}>Guarda la diretta</button>}
        {joined && <button type="button" className="sp-close" onClick={() => { setJoined(false); setFrame(null); }}>Esci dalla diretta</button>}
        <ReportForm busy={busy} onSend={onReport} />
      </div>
      {error && <p role="alert" className="sp-error">{error}</p>}
    </div>
  );
}

function Broadcasting({ client, matchId, onEnded }: { client: import('@supabase/supabase-js').SupabaseClient; matchId: string; onEnded: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  useEffect(() => {
    let closed = false;
    let sender: Sender | null = null;
    let stream: MediaStream | null = null;
    let lock: { release: () => Promise<void> } | null = null;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { exact: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
        if (closed) { stream.getTracks().forEach((t) => t.stop()); return; }
        const v = videoRef.current;
        if (!v) return;
        v.srcObject = stream;
        await v.play().catch(() => undefined);
        sender = await startSending(client, matchId, v, setProblem);
        if (closed) { await sender.stop(false); return; }
        setSending(true);
        try { lock = await (navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request('screen') ?? null; } catch { /* facoltativo */ }
      } catch (e) {
        setProblem(e instanceof Error ? e.message : 'Fotocamera non disponibile');
      }
    })();
    return () => { closed = true; stream?.getTracks().forEach((t) => t.stop()); void sender?.stop(true); void lock?.release(); };
  }, [client, matchId]);
  // Se lo staff o il sistema ferma la diretta, lo stato cambia e l'invio termina con lo smontaggio.
  useEffect(() => {
    const t = setInterval(onEnded, 8_000);
    return () => clearInterval(t);
  }, [onEnded]);
  return (
    <div className="fc-op">
      <h3 className="md-sub">{sending ? 'Stai trasmettendo' : 'Avvio della trasmissione…'}</h3>
      <div className="fc-preview"><video ref={videoRef} autoPlay playsInline muted className="fc-video" aria-label="Anteprima della fotocamera" /></div>
      <p className="fc-note">Tieni lo schermo acceso e l’app in primo piano: se esci, la trasmissione si interrompe. Non c’è audio e nulla viene registrato.</p>
      {problem && <p role="alert" className="sp-error">{problem}</p>}
    </div>
  );
}

const RULES = [
  'Riprendi solo il campo e la partita: niente spalti, panchine da vicino, minorenni fuori dal gioco o conversazioni.',
  'Fotocamera posteriore, telefono in orizzontale, senza microfono: il video non porta audio.',
  'Non registrare, non condividere il link, non riprendere schermate.',
  'Puoi fermare la diretta in qualsiasi momento; lo staff può fermarla per te.',
];

function Operator({ s, busy, loadOk, onAccept, onStart }: { s: FancamStatus; busy: boolean; loadOk: boolean; onAccept: () => void; onStart: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [testing, setTesting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [check, setCheck] = useState<{ warning: string | null; grass: number } | null>(null);
  const [landscape, setLandscape] = useState(() => window.innerWidth > window.innerHeight);
  const net = connectionHint((navigator as Navigator & { connection?: { effectiveType?: string; downlink?: number } }).connection);

  useEffect(() => {
    const on = () => setLandscape(window.innerWidth > window.innerHeight);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);

  const stopPreview = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setTesting(false);
  }, []);
  useEffect(() => stopPreview, [stopPreview]);

  async function startPreview() {
    setProblem(null);
    try {
      // Posteriore obbligatoria: se non esiste una camera posteriore la richiesta fallisce e non si prosegue.
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { exact: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) videoRef.current.srcObject = stream;
      setTesting(true);
    } catch {
      setProblem('Non riesco ad usare la fotocamera posteriore. Consenti l’accesso alla fotocamera oppure usa un telefono con camera posteriore.');
    }
  }

  // Controllo indicativo ogni 2 secondi mentre l'anteprima è attiva
  useEffect(() => {
    if (!testing) return;
    const canvas = document.createElement('canvas');
    canvas.width = 64; canvas.height = 36;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const t = setInterval(() => {
      const v = videoRef.current;
      if (!ctx || !v || v.videoWidth === 0) return;
      ctx.drawImage(v, 0, 0, 64, 36);
      setCheck(frameCheck(ctx.getImageData(0, 0, 64, 36).data));
    }, 2000);
    return () => clearInterval(t);
  }, [testing]);

  return (
    <div className="fc-op">
      <h3 className="md-sub">Sei l’operatore di questa diretta</h3>
      {!s.accepted ? (
        <>
          <ul className="fc-rules">{RULES.map((r) => <li key={r}>{r}</li>)}</ul>
          <button type="button" className="sp-submit" disabled={busy} onClick={onAccept}>HO LETTO E ACCETTO LE REGOLE</button>
        </>
      ) : (
        <>
          {!landscape && <p className="ml-error" role="status">Ruota il telefono in orizzontale.</p>}
          <div className="fc-preview">
            <video ref={videoRef} autoPlay playsInline muted className="fc-video" aria-label="Anteprima della fotocamera" />
            {testing && <div className="fc-guide" aria-hidden="true"><span>Il campo deve riempire l’inquadratura</span></div>}
            {!testing && <p>Anteprima spenta</p>}
          </div>
          {check?.warning && <p className="ml-error" role="status">{check.warning} (controllo indicativo)</p>}
          <p className={net.ok ? 'fc-note' : 'ml-error'}>{net.text}</p>
          <div className="fc-actions">
            {testing
              ? <button type="button" className="sp-close" onClick={stopPreview}>Spegni l’anteprima</button>
              : <button type="button" className="sp-close" onClick={startPreview}>Prova l’inquadratura</button>}
            <button type="button" className="sp-submit" disabled={busy || !testing || !landscape || !loadOk} onClick={onStart}>AVVIA LA DIRETTA</button>
          </div>
          {!loadOk && <p className="fc-note">La diretta non può partire: l’interruttore generale è spento.</p>}
          {problem && <p role="alert" className="sp-error">{problem}</p>}
          <p className="fc-note">L’anteprima resta sul tuo telefono. Il sistema non garantisce che nell’inquadratura compaia solo il campo: la responsabilità dell’inquadratura è tua.</p>
        </>
      )}
    </div>
  );
}
