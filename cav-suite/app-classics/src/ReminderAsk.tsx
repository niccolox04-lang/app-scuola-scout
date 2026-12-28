// Chiede (una volta sola) se inviare promemoria via email. Con consenso registrato. Stesso pannello si usa dal Profilo per cambiarli.
import { useEffect, useState } from "react";
import { getSupabase, supabaseConfigured } from "./storage/client";
import { LEGAL_VERSION } from "./legal/config";
import Overlay from "./ui/Overlay";
import { toast } from "./ui/fx";

type Pref = { enabled: boolean; every_days: number; asked_at: string | null };
// Spento finché non esiste un servizio che invia davvero le email (la funzione Netlify reminders.ts è stata rimossa).
// Così non si raccoglie un consenso per messaggi che non partirebbero. Riattivare a true quando il mittente è pronto.
const REMINDERS_ATTIVI = false;
const OPTIONS = [{ d: 2, t: "Ogni 2 giorni", s: "Un promemoria breve, se non studi." }, { d: 7, t: "Una volta a settimana", s: "Il minimo per non dimenticare." }] as const;

export async function savePref(uid: string, enabled: boolean, every: number, hadRow: boolean) {
  const sb = await getSupabase();
  const body = { enabled, every_days: every, asked_at: new Date().toISOString() };
  if (enabled) await sb.from("classics_consensi").upsert({ user_id: uid, doc: "promemoria_email", version: LEGAL_VERSION, age_confirmed: true }, { onConflict: "user_id,doc,version", ignoreDuplicates: true });
  const r = hadRow ? await sb.from("classics_promemoria").update(body).eq("user_id", uid) : await sb.from("classics_promemoria").insert({ user_id: uid, ...body });
  return !r.error;
}

export function ReminderAsk({ mode }: { mode: "ask" | "settings" }) {
  const [uid, setUid] = useState<string | null>(null), [pref, setPref] = useState<Pref | null | undefined>(undefined), [open, setOpen] = useState(false);
  useEffect(() => {
    if (!supabaseConfigured) return;
    (async () => {
      const sb = await getSupabase(), u = (await sb.auth.getUser()).data.user?.id; if (!u) return;
      setUid(u);
      const r = await sb.from("classics_promemoria").select("enabled,every_days,asked_at").eq("user_id", u).maybeSingle();
      setPref((r.data as Pref | null) ?? null);
      if (mode === "ask" && (!r.data || !r.data.asked_at)) setTimeout(() => setOpen(true), 4000);
    })();
  }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps
  const choose = async (enabled: boolean, every: number) => {
    if (!uid) return;
    const ok = await savePref(uid, enabled, every, pref !== null && pref !== undefined);
    if (!ok) { toast("Non sono riuscito a salvare la scelta", "err"); return; }
    setPref({ enabled, every_days: every, asked_at: new Date().toISOString() }); setOpen(false);
    toast(enabled ? "Promemoria attivati: li riceverai all'indirizzo di registrazione" : "Promemoria non attivati", "ok");
  };
  if (!REMINDERS_ATTIVI || !uid || pref === undefined) return null;
  if (mode === "settings") {
    const on = !!pref?.enabled;
    return <section className="rm-card" aria-label="Promemoria via email">
      <header className="rm-head"><span className="rm-bell" aria-hidden="true">🔔</span>
        <div><b>Promemoria di studio</b><small>via email, solo se non studi</small></div>
        <span className="rm-status" data-on={on}>{on ? "attivi" : "disattivati"}</span></header>
      <div className="rm-opts" role="radiogroup" aria-label="Frequenza">
        {OPTIONS.map((o) => <button key={o.d} role="radio" aria-checked={on && pref?.every_days === o.d} className="rm-opt" onClick={() => choose(true, o.d)}>
          <b>{o.t}</b><small>{o.s}</small></button>)}
        <button role="radio" aria-checked={!on} className="rm-opt rm-off" onClick={() => choose(false, pref?.every_days ?? 7)}><b>Nessuno</b><small>niente email</small></button>
      </div>
      <details className="rm-preview"><summary>Come appare l'email</summary>
        <div className="rm-mail"><div className="rm-mail-subj">Il tuo promemoria di studio</div>
          <p>Ciao! È un buon momento per un ripasso di qualche minuto.</p><p>Hai 3 parole da ripassare oggi.</p><p className="rm-mail-link">Disattiva i promemoria con il link in fondo a ogni email.</p></div>
      </details>
      <p className="rm-foot">Non inviamo pubblicità. Il tuo indirizzo serve solo per questi promemoria, e lo puoi cancellare insieme all'account.</p>
    </section>;
  }
  return <Overlay open={open} onClose={() => setOpen(false)} title="Vuoi qualche promemoria?">
    <div className="space-y-3 px-5 pb-5 text-sm">
      <p>Possiamo scriverti all'indirizzo con cui ti sei registrato, solo per ricordarti di studiare. Non inviamo pubblicità e non diamo i tuoi dati a nessuno.</p>
      {OPTIONS.map((o) => <button key={o.d} className="w-full text-left" onClick={() => choose(true, o.d)}><b>{o.t}</b><br /><small style={{ color: "var(--muted)" }}>{o.s}</small></button>)}
      <button className="w-full" onClick={() => choose(false, 7)}>No, grazie</button>
      <p className="text-xs" style={{ color: "var(--muted)" }}>Puoi cambiare idea dal Profilo, e ogni email ha un link per disattivarli. Dettagli nell'informativa.</p>
    </div></Overlay>;
}
