import { useEffect, useRef, useState } from "react";
import { getSupabase, supabaseConfigured } from "./client";
import { freshState, type State } from "../store";

// Accesso con email e password + sincronizzazione su user_state.
// Regole: i dati dell'account sono la fonte di verita'. Al primo accesso di un account nuovo il dispositivo parte vuoto.
// Al logout il dispositivo viene svuotato, cosi' il prossimo utente non vede nulla di quello precedente.
export type SyncStatus = "off" | "loading" | "signed-out" | "syncing" | "ok" | "error";
export type Sync = {
  status: SyncStatus; email: string; name: string; avatar: string; msg: string;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  syncNow: () => Promise<void>;
};
export const BACKUP_KEY = "cav-classics:backup";
type Session = { user: { id: string; email?: string; user_metadata?: Record<string, unknown> } } | null;

function keepBackup(s: State) { try { localStorage.setItem(BACKUP_KEY, JSON.stringify(s)); } catch { /* spazio pieno */ } }
function wipeDevice() { try { Object.keys(localStorage).filter((k) => k.startsWith("cav-classics:") && k !== "cav-classics:cookie-info" && k !== BACKUP_KEY).forEach((k) => localStorage.removeItem(k)); } catch { /* */ } }

export function useSync(s: State, replace: (n: State) => void): Sync {
  const [status, setStatus] = useState<SyncStatus>(supabaseConfigured ? "loading" : "off");
  const [email, setEmail] = useState(""), [name, setName] = useState(""), [avatar, setAvatar] = useState(""), [msg, setMsg] = useState("");
  const uid = useRef<string | null>(null), cur = useRef(s), last = useRef(0);
  cur.current = s;

  const fail = (e: unknown) => { setStatus("error"); setMsg((e as { message?: string })?.message || "Errore di sincronizzazione."); };

  const push = async (snap: State = cur.current) => {
    if (!uid.current) return;
    const sb = await getSupabase();
    setStatus("syncing");
    const { error } = await sb.from("user_state").upsert({ user_id: uid.current, data: snap, updated_at: new Date().toISOString() });
    if (error) return fail(error);
    last.current = snap.updatedAt ?? 0;
    setStatus("ok"); setMsg("");
  };

  const pull = async () => {
    if (!uid.current) return;
    const sb = await getSupabase();
    setStatus("syncing");
    const { data, error } = await sb.from("user_state").select("data").eq("user_id", uid.current).maybeSingle();
    if (error) return fail(error);
    const remote = data?.data as State | undefined;
    if (remote) {
      keepBackup(cur.current);
      replace(remote); last.current = remote.updatedAt ?? 0;
      setStatus("ok"); setMsg("");
    } else {
      // Account nuovo: nessun dato sul cloud. Il dispositivo parte vuoto (il precedente stato resta nel backup locale).
      keepBackup(cur.current);
      const fresh = freshState();
      replace(fresh);
      await push(fresh);
    }
  };

  const applySession = async (session: Session) => {
    if (!session) {
      uid.current = null; setEmail(""); setName(""); setAvatar("");
      setStatus(supabaseConfigured ? "signed-out" : "off");
      return;
    }
    uid.current = session.user.id;
    setEmail(session.user.email ?? "");
    setName(String(session.user.user_metadata?.full_name ?? ""));
    setAvatar(String(session.user.user_metadata?.avatar_url ?? ""));
    await pull();
  };

  useEffect(() => {
    if (!supabaseConfigured) return;
    let dead = false, unsub: (() => void) | undefined;
    getSupabase().then(async (sb) => {
      if (dead) return;
      await applySession((await sb.auth.getSession()).data.session as Session);
      const { data } = sb.auth.onAuthStateChange((_event: unknown, session: unknown) => { void applySession(session as Session); });
      unsub = () => data.subscription.unsubscribe();
    }).catch(fail);
    return () => { dead = true; unsub?.(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!uid.current || !s.updatedAt || s.updatedAt <= last.current) return;
    const t = setTimeout(() => { void push().catch(fail); }, 3000);
    return () => clearTimeout(t);
  }, [s.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps

  const signIn = async (e: string, p: string) => {
    if (!supabaseConfigured) return;
    setMsg("");
    const sb = await getSupabase();
    const { error } = await sb.auth.signInWithPassword({ email: e.trim(), password: p });
    if (error) setMsg(error.message);
  };

  const signUp = async (e: string, p: string) => {
    if (!supabaseConfigured) return;
    setMsg("");
    const sb = await getSupabase();
    const { data, error } = await sb.auth.signUp({ email: e.trim(), password: p, options: { emailRedirectTo: window.location.origin } });
    if (error) { setMsg(error.message); return; }
    if (!data.session) setMsg("Registrazione riuscita: apri il link di conferma che ti abbiamo inviato all'email, poi accedi.");
  };

  const signOut = async () => {
    if (!supabaseConfigured) return;
    const sb = await getSupabase();
    await sb.auth.signOut();
    await applySession(null);
    // Il dispositivo torna vuoto: nessun dato dell'utente uscito resta visibile
    const fresh = freshState();
    wipeDevice();
    replace(fresh);
  };

  return {
    status, email, name, avatar, msg, signIn, signUp, signOut,
    syncNow: async () => { try { await pull(); } catch (x) { fail(x); } },
  };
}
