import { useEffect, useState } from 'react';
import { go, query } from '../lib/rotta.ts';
import { isLocal, supabase } from '../lib/supabase.ts';
import { Camillo, type Umore } from '../ui/Camillo.tsx';
import { A, Tasto } from '../ui/Comuni.tsx';
import { Icona } from '../ui/Icona.tsx';
import { Veduta } from '../ui/Paesaggio.tsx';

export const emailScuola = (e: string) => /^[^\s@]+@lcavour\.it$/i.test(e.trim());
export function errPassword(p: string): string | null { return p.length < 8 ? 'Almeno 8 caratteri' : !/[a-z]/i.test(p) || !/[^a-z]/i.test(p) ? 'Usa lettere e almeno un numero o simbolo' : null; }
function spiega(e: { code?: string; message?: string; status?: number }): string {
  const c = e.code ?? '';
  if (c === 'invalid_credentials') return 'Email o password non corretti.';
  if (c === 'email_not_confirmed') return 'Devi prima confermare la tua email. Ti rimandiamo il messaggio?';
  if (c.includes('rate_limit') || e.status === 429) return 'Troppi tentativi. Aspetta qualche minuto e riprova.';
  if (c === 'otp_expired') return 'Il link è scaduto o è già stato usato.';
  if (c === 'weak_password') return 'Scegli una password più difficile da indovinare.';
  if (c === 'same_password') return 'Scegli una password diversa da quella di prima.';
  if (/database error/i.test(e.message ?? '')) return 'Non è stato possibile iscriverti. Serve la tua email @lcavour.it. Se è giusta, le iscrizioni potrebbero essere chiuse: chiedi a chi gestisce l\'app.';
  return 'Non riesco a collegarmi. Controlla la connessione e riprova.';
}
const Quadro = ({ umore = 'sereno', t, children }: { umore?: Umore; t: string; children: React.ReactNode }) => (
  <main className="porta l4"><Veduta n={4} className="porta-vista" /><A to="/" className="tondo" aria-label="Torna all'inizio"><Icona n="dietro" /></A><div className="porta-in"><Camillo umore={umore} /><div className="foglio"><h1>{t}</h1>{children}</div></div></main>
);
const CampoPass = ({ v, set, label, nuovo, err }: { v: string; set: (s: string) => void; label: string; nuovo?: boolean; err?: string | null }) => {
  const [see, setSee] = useState(false);
  return <label className="campo"><span>{label}</span><span className="con-occhio"><input type={see ? 'text' : 'password'} value={v} onChange={(e) => set(e.target.value)} autoComplete={nuovo ? 'new-password' : 'current-password'} required aria-invalid={Boolean(err)} /><button type="button" className="tondo" aria-label={see ? 'Nascondi la password' : 'Mostra la password'} aria-pressed={see} onClick={() => setSee(!see)}><Icona n="occhio" /></button></span>{err && <small className="err">{err}</small>}</label>;
};

export function Accesso({ modo }: { modo: 'accedi' | 'registrati' | 'recupera' }) {
  const [email, setEmail] = useState(''); const [pass, setPass] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null); const [sent, setSent] = useState<'signup' | 'recovery' | null>(null); const [tried, setTried] = useState(false); const [wait, setWait] = useState(0);
  useEffect(() => { if (wait > 0) { const t = setTimeout(() => setWait(wait - 1), 1000); return () => clearTimeout(t); } }, [wait]);
  const mail = email.trim().toLowerCase(); const badMail = tried && !emailScuola(mail) ? 'Usa la tua email istituzionale, quella che finisce con @lcavour.it' : null; const badPass = tried && modo === 'registrati' ? errPassword(pass) : null;
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setTried(true); setErr(null);
    if (!emailScuola(mail) || (modo === 'registrati' && errPassword(pass))) return;
    setBusy(true);
    const r = modo === 'accedi' ? await supabase.auth.signInWithPassword({ email: mail, password: pass }) : modo === 'registrati' ? await supabase.auth.signUp({ email: mail, password: pass, options: { emailRedirectTo: `${location.origin}/conferma` } }) : await supabase.auth.resetPasswordForEmail(mail, { redirectTo: `${location.origin}/nuova-password` });
    setBusy(false);
    if (r.error) { setErr(spiega(r.error)); if (r.error.code === 'email_not_confirmed') setSent(null); return; }
    if (modo === 'accedi') go('/', true); else { setSent(modo === 'registrati' ? 'signup' : 'recovery'); setWait(60); }
  }
  async function resend() {
    setBusy(true); const r = sent === 'recovery' ? await supabase.auth.resetPasswordForEmail(mail, { redirectTo: `${location.origin}/nuova-password` }) : await supabase.auth.resend({ type: 'signup', email: mail, options: { emailRedirectTo: `${location.origin}/conferma` } }); setBusy(false);
    if (r.error) setErr(spiega(r.error)); else { setErr(null); setSent(sent ?? 'signup'); setWait(60); }
  }
  if (sent) return (
    <Quadro umore="festa" t="Controlla la posta">
      <p>{sent === 'signup' ? <>Se è la prima volta che ti registri, troverai un messaggio a <b>{mail}</b>. Aprilo e premi «Conferma la mia email».</> : <>Se <b>{mail}</b> ha un account, troverai un messaggio per scegliere una nuova password.</>}</p>
      <p className="nota">Non lo vedi? Guarda nello spam e aspetta un paio di minuti.</p>
      {isLocal && <p className="nota ok">Stai usando la versione sul tuo computer: apri la <a href={`${import.meta.env.VITE_SUPABASE_URL}/posta`} target="_blank" rel="noreferrer">posta locale</a>.</p>}
      {err && <p className="err" role="alert">{err}</p>}
      <Tasto tono="chiaro" largo attesa={busy} disabled={wait > 0} onClick={resend}>{wait > 0 ? `Rimanda tra ${wait} s` : 'Rimanda il messaggio'}</Tasto><A to="/accedi" className="tasto t-testo" onClick={() => setSent(null)}>{sent === 'signup' ? 'Ho già confermato: accedi' : 'Torna all\'accesso'}</A>
    </Quadro>
  );
  return (
    <Quadro umore={err ? 'triste' : 'sereno'} t={modo === 'accedi' ? 'Riprendi da dove eri' : modo === 'registrati' ? 'Prendi posto alla scacchiera' : 'Password dimenticata?'}>
      <form onSubmit={submit} noValidate>
        <label className="campo"><span>Email di scuola</span><input type="email" inputMode="email" autoComplete="email" autoCapitalize="none" placeholder="nome.cognome@lcavour.it" value={email} onChange={(e) => setEmail(e.target.value)} required aria-invalid={Boolean(badMail)} autoFocus />{badMail && <small className="err">{badMail}</small>}</label>
        {modo !== 'recupera' && <CampoPass v={pass} set={setPass} label={modo === 'accedi' ? 'Password' : 'Scegli una password'} nuovo={modo === 'registrati'} err={badPass} />}
        {err && <p className="err" role="alert">{err}</p>}
        {err?.includes('confermare') && <Tasto tono="chiaro" largo onClick={resend}>Rimanda l'email di conferma</Tasto>}
        <Tasto type="submit" largo attesa={busy}>{modo === 'accedi' ? 'Accedi' : modo === 'registrati' ? 'Crea account' : 'Mandami il link'}</Tasto>
      </form>
      {modo === 'accedi' ? <div className="fila centro"><A to="/registrati" className="tasto t-testo">Non hai un account? Registrati</A><A to="/recupera" className="tasto t-testo">Password dimenticata</A></div> : <A to="/accedi" className="tasto t-testo">Hai già un account? Accedi</A>}
      {modo === 'registrati' && <p className="nota centro">Non usare la password della scuola o di altri siti. Leggi l&apos;<A to="/privacy">informativa sulla privacy</A>.</p>}
    </Quadro>
  );
}

/** Il link si conferma con un pulsante: così i controlli automatici della posta non lo consumano. */
export function Conferma() {
  const [st, setSt] = useState<'pronto' | 'attesa' | 'fatto' | 'errore'>(query().get('token_hash') ? 'pronto' : 'errore'); const [msg, setMsg] = useState('Il link non è completo. Riaprilo dal messaggio.');
  async function conf() {
    setSt('attesa'); const { error } = await supabase.auth.verifyOtp({ token_hash: query().get('token_hash')!, type: 'email' });
    if (error) { setMsg(spiega(error)); setSt('errore'); } else setSt('fatto');
  }
  if (st === 'errore') return <Quadro umore="triste" t="Link non valido"><p>{msg}</p><p>Se hai già confermato, accedi. Altrimenti registrati di nuovo con la stessa email: ti arriverà un messaggio nuovo.</p><A to="/accedi" className="tasto largo">Accedi</A><A to="/registrati" className="tasto t-testo">Registrati di nuovo</A></Quadro>;
  if (st === 'fatto') return <Quadro umore="festa" t="Email confermata"><p>Tutto pronto. Manca solo il tuo nome da giocatore.</p><Tasto largo onClick={() => go('/', true)}>Entra</Tasto></Quadro>;
  return <Quadro t="Un'ultima mossa"><p>Premi il pulsante per confermare che questa email è tua.</p><Tasto largo attesa={st === 'attesa'} onClick={conf}>Conferma la mia email</Tasto></Quadro>;
}
export function NuovaPassword() {
  const [pass, setPass] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null); const [ok, setOk] = useState(false); const [ver, setVer] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); const b = errPassword(pass); if (b) return setErr(b); setBusy(true); setErr(null);
    if (!ver) { const { error } = await supabase.auth.verifyOtp({ token_hash: query().get('token_hash') ?? '', type: 'recovery' }); if (error) { setBusy(false); return setErr(`${spiega(error)} Chiedine uno nuovo.`); } setVer(true); }
    const { error } = await supabase.auth.updateUser({ password: pass }); setBusy(false); if (error) setErr(spiega(error)); else setOk(true);
  }
  if (ok) return <Quadro umore="festa" t="Password cambiata"><Tasto largo onClick={() => go('/', true)}>Entra</Tasto></Quadro>;
  return <Quadro t="Scegli una nuova password"><form onSubmit={submit}><CampoPass v={pass} set={setPass} label="Nuova password" nuovo />{err && <p className="err" role="alert">{err}</p>}<Tasto type="submit" largo attesa={busy}>Salva la password</Tasto></form><A to="/recupera" className="tasto t-testo">Chiedi un nuovo link</A></Quadro>;
}
