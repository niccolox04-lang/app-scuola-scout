import { useEffect, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import { getSupabase, supabaseConfigured } from "./storage/client";
import Overlay from "./ui/Overlay";
import { toast } from "./ui/fx";
import type { State } from "./store";

// Dopo un po' d'uso (3 lezioni completate): chiede UNA valutazione, salvata sul tuo account. Si puo' rimandare o non rivedere piu'.
export default function RatingPrompt({ s, setS }: { s: State; setS: Dispatch<SetStateAction<State>> }) {
  const due = supabaseConfigured && !s.rate?.done && Date.now() > (s.rate?.snooze ?? 0);
  const [open, setOpen] = useState(false), [stars, setStars] = useState(0), [hov, setHov] = useState(0), [txt, setTxt] = useState(""), [busy, setBusy] = useState(false), [msg, setMsg] = useState("");
  useEffect(() => { // compare dopo 5 minuti di uso nella stessa sessione
    if (!due) return;
    let start = Date.now();
    try { const saved = Number(sessionStorage.getItem("cav-session-start") || 0); if (saved) start = saved; else sessionStorage.setItem("cav-session-start", String(start)); } catch { /* */ }
    const t = setTimeout(() => setOpen(true), Math.max(0, start + 5 * 60e3 - Date.now()));
    return () => clearTimeout(t);
  }, [due]);
  const later = (days: number, never = false) => { setOpen(false); setS((p) => ({ ...p, rate: never ? { ...p.rate, done: true } : { ...p.rate, snooze: Date.now() + days * 864e5 } })); };
  const send = async () => {
    if (!stars) return; setBusy(true); setMsg("");
    try {
      const sb = await getSupabase(), uid = (await sb.auth.getUser()).data.user?.id; if (!uid) throw new Error("no user");
      const { error } = await sb.from("ratings").upsert({ user_id: uid, stars, comment: txt.trim().slice(0, 500) || null }, { onConflict: "user_id" });
      if (error) throw error;
      setS((p) => ({ ...p, rate: { ...p.rate, done: true } })); setOpen(false); toast("Grazie per la valutazione!", "ok");
    } catch { setMsg("Non sono riuscito a inviarla: riprova più tardi."); }
    setBusy(false);
  };
  if (!due) return null;
  return <Overlay open={open} onClose={() => later(14)} title="Come ti trovi con CΛV Classics?">
    <div className="space-y-3 px-5 pb-5 text-sm">
      <p>Stai usando CΛV Classics da un po'. Una valutazione ci aiuta a migliorare l'app.</p>
      <div className="flex justify-center gap-1" role="radiogroup" aria-label="Valutazione da 1 a 5 stelle" onMouseLeave={() => setHov(0)}>
        {[1, 2, 3, 4, 5].map((n) => <button key={n} role="radio" aria-checked={stars === n} aria-label={`${n} ${n === 1 ? "stella" : "stelle"}`} onMouseEnter={() => setHov(n)} onClick={() => setStars(n)} data-no-ripple
          style={{ fontSize: "2.2rem", lineHeight: 1, padding: ".1rem .25rem", background: "none", border: 0, boxShadow: "none", color: n <= (hov || stars) ? "var(--gold, #d8b45c)" : "var(--line)", transition: "transform .15s", transform: n <= (hov || stars) ? "scale(1.12)" : "none" }}>★</button>)}</div>
      <textarea value={txt} onChange={(e) => setTxt(e.target.value)} rows={3} maxLength={500} placeholder="Un commento (facoltativo). Non scrivere dati personali." className="w-full p-2" />
      <p className="text-xs" style={{ color: "var(--muted)" }}>La valutazione è collegata al tuo account e puoi modificarla o cancellarla (anche eliminando l'account). Vedi l'<a href="#privacy" target="_blank" rel="noreferrer" className="underline">informativa</a>.</p>
      {msg && <p role="alert">{msg}</p>}
      <div className="flex flex-wrap gap-2"><button className="btn" disabled={!stars || busy} onClick={send}>{busy ? "…" : "Invia"}</button><button onClick={() => later(14)}>Più tardi</button><button onClick={() => later(0, true)}>Non chiedermelo più</button></div>
    </div></Overlay>;
}
