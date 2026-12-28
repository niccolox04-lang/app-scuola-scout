import type { Session } from '@supabase/supabase-js';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type App as AppT, AppCtx, type Signal } from './lib/contesto.tsx';
import { spegniAvvisi } from './lib/avvisi.ts';
import { go, usePath } from './lib/rotta.ts';
import { rpc, supabase } from './lib/supabase.ts';
import { suona } from './lib/suoni.ts';
import type { Me } from './lib/tipi.ts';
import { TRAGUARDI } from './contenuti/traguardi.ts';
import { Caricamento, Guasto } from './ui/Comuni.tsx';
import Anteprima from './pagine/Anteprima.tsx';
import { Accesso, Conferma, NuovaPassword } from './pagine/Accesso.tsx';
import Cornice from './pagine/Cornice.tsx';

const L = {
  Benvenuto: lazy(() => import('./pagine/Benvenuto.tsx')), Cammino: lazy(() => import('./pagine/allena/Cammino.tsx')), Lezione: lazy(() => import('./pagine/allena/Lezione.tsx')), Palestra: lazy(() => import('./pagine/allena/Palestra.tsx')),
  Tattiche: lazy(() => import('./pagine/allena/Tattiche.tsx')), Assalto: lazy(() => import('./pagine/allena/Assalto.tsx')), Coordinate: lazy(() => import('./pagine/allena/Coordinate.tsx')), Ripasso: lazy(() => import('./pagine/allena/Ripasso.tsx')), Studio: lazy(() => import('./pagine/allena/Studio.tsx')), Piano: lazy(() => import('./pagine/allena/Piano.tsx')),
  Gioca: lazy(() => import('./pagine/gioca/Gioca.tsx')), Online: lazy(() => import('./pagine/gioca/Online.tsx')), Solo: lazy(() => import('./pagine/gioca/Solo.tsx')), Personaggi: lazy(() => import('./pagine/gioca/Personaggi.tsx')), SuMisura: lazy(() => import('./pagine/gioca/SuMisura.tsx')), Torneo: lazy(() => import('./pagine/gioca/Torneo.tsx')), Analisi: lazy(() => import('./pagine/gioca/Analisi.tsx')), Storico: lazy(() => import('./pagine/gioca/Storico.tsx')),
  Classifiche: lazy(() => import('./pagine/Classifiche.tsx')), Profilo: lazy(() => import('./pagine/Profilo.tsx')), Impostazioni: lazy(() => import('./pagine/Impostazioni.tsx')), Giocatore: lazy(() => import('./pagine/Giocatore.tsx')), Admin: lazy(() => import('./pagine/Admin.tsx')), Privacy: lazy(() => import('./pagine/Privacy.tsx')),
};

function Rotte({ path }: { path: string }) {
  const [p] = path.split('?'); const s = p.split('/').filter(Boolean); const [a, b] = s;
  switch (a) {
    case undefined: case 'cammino': return <L.Cammino />;
    case 'lezione': return <L.Lezione key={path} id={b} />;
    case 'palestra':
      switch (b) {
        case undefined: return <L.Palestra />; case 'tattiche': return <L.Tattiche key={path} />; case 'giorno': return <L.Tattiche key={path} giorno />; case 'assalto': return <L.Assalto key="a" modo="assalto" />; case 'sopravvivenza': return <L.Assalto key="s" modo="sopravvivenza" />;
        case 'coordinate': return <L.Coordinate />; case 'ripasso': return <L.Ripasso />; case 'aperture': case 'finali': return <L.Studio key={path} tipo={b} id={s[2]} />; case 'piano': return <L.Piano />;
      } break;
    case 'gioca':
      switch (b) { case undefined: return <L.Gioca />; case 'personaggi': return <L.Personaggi />; case 'su-misura': return <L.SuMisura />; case 'solo': return <L.Solo key={path} />; case 'torneo': return <L.Torneo key={s[2]} id={s[2]} />; case 'storico': return <L.Storico />; }
      break;
    case 'partita': return <L.Online key={b} id={b} />;
    case 'analisi': return <L.Analisi key={path} tipo={b} id={s[2]} />;
    case 'classifiche': return <L.Classifiche />; case 'profilo': return <L.Profilo />; case 'impostazioni': return <L.Impostazioni />; case 'giocatore': return <L.Giocatore key={b} nick={decodeURIComponent(b ?? '')} />; case 'admin': return <L.Admin key={b} vista={b} />; case 'privacy': return <L.Privacy />;
  }
  return <Guasto testo="Questa pagina non esiste." riprova={() => go('/')} />;
}

export default function App() {
  const path = usePath(); const p0 = path.split('?')[0];
  const [session, setSession] = useState<Session | null | undefined>(undefined); const [me, setMe] = useState<Me | null>(null); const [err, setErr] = useState<string | null>(null);
  const [toasts, setToasts] = useState<{ id: number; t: string; k: string }[]>([]); const ls = useRef(new Set<(s: Signal) => void>());
  const uid = session?.user.id;

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  const refresh = useCallback(async () => { try { setMe(await rpc<Me>('me')); setErr(null); } catch (e) { setErr((e as Error).message); } }, []);
  useEffect(() => { if (uid) void refresh(); else setMe(null); }, [uid, refresh]);

  const toast = useCallback((t: string, k = 'ok') => { const id = Date.now() + Math.random(); setToasts((x) => [...x.slice(-2), { id, t, k }]); setTimeout(() => setToasts((x) => x.filter((y) => y.id !== id)), k === 'err' ? 5500 : 3600); }, []);
  const fail = useCallback((e: unknown) => toast(e instanceof Error ? e.message : 'Qualcosa è andato storto.', 'err'), [toast]);
  const listen = useCallback((f: (s: Signal) => void) => { ls.current.add(f); return () => { ls.current.delete(f); }; }, []);
  const signOut = useCallback(async () => { await spegniAvvisi().catch(() => {}); await supabase.auth.signOut(); go('/', true); }, []);
  const badge = useCallback((codes: string[]) => codes.forEach((c, i) => setTimeout(() => { suona('vittoria'); toast(`Traguardo: ${TRAGUARDI[c]?.n ?? c}`, 'xp'); }, 600 + i * 1500)), [toast]);

  // un solo canale privato per utente: il server avvisa, l'app rilegge
  useEffect(() => {
    if (!uid) return;
    let on = true; const ch = supabase.channel(`user:${uid}`, { config: { private: true } });
    void supabase.realtime.setAuth().then(() => { if (on) ch.on('broadcast', { event: '*' }, (m) => ls.current.forEach((f) => f({ event: m.event, payload: m.payload ?? {} }))).subscribe(); });
    return () => { on = false; void supabase.removeChannel(ch); };
  }, [uid]);
  useEffect(() => listen((s) => {
    if (s.event !== 'start' || !s.payload.game) return;
    if (s.payload.live) { suona('inizio'); go(`/partita/${s.payload.game}`); } else toast('Una nuova partita a giorni è iniziata');
  }), [listen, toast]);

  useEffect(() => {   // tocco su un avviso con l'app già aperta
    const f = (e: MessageEvent) => { if (e.data?.vai === '/gioca') go('/gioca'); };
    navigator.serviceWorker?.addEventListener('message', f); return () => navigator.serviceWorker?.removeEventListener('message', f);
  }, []);

  const ctx = useMemo<AppT | null>(() => (me ? { me, refresh, toast, fail, listen, signOut, badge } : null), [me, refresh, toast, fail, listen, signOut, badge]);
  const wait = <main className="intera"><Caricamento /></main>;
  const overlay = <div className="toasts" role="status" aria-live="polite">{toasts.map((t) => <div key={t.id} className={`toast ${t.k}`}>{t.t}</div>)}</div>;

  let page;
  if (p0 === '/conferma') page = <Conferma />;
  else if (p0 === '/nuova-password') page = <NuovaPassword />;
  else if (session === undefined) page = wait;
  else if (!session) page = p0 === '/accedi' || p0 === '/registrati' || p0 === '/recupera' ? <Accesso key={p0} modo={p0.slice(1) as 'accedi'} /> : p0 === '/privacy' ? <main className="intera"><Suspense fallback={wait}><L.Privacy /></Suspense></main> : <Anteprima />;
  else if (err && !me) page = <main className="intera"><Guasto testo={err} riprova={refresh} /><p className="centro"><button type="button" className="tasto t-testo" onClick={signOut}>Esci dall'account</button></p></main>;
  else if (!ctx) page = wait;
  else if (!ctx.me.nickname) page = <Suspense fallback={wait}>{p0 === '/privacy' ? <main className="intera"><L.Privacy /></main> : <L.Benvenuto />}</Suspense>;
  else page = <Cornice path={path}><Suspense fallback={<Caricamento />}><Rotte path={path} /></Suspense></Cornice>;
  return <AppCtx.Provider value={ctx}>{page}{overlay}</AppCtx.Provider>;
}
