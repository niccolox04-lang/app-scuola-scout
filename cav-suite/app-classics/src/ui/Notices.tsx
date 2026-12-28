import { useEffect, useState } from "react";
import { getSupabase, supabaseConfigured } from "../storage/client";
import Overlay from "./Overlay";
import { Icon } from "./Logo";

type N = { id: number; title: string; body: string; kind: string };
// Popup per le notifiche non lette (es. "Sei stato approvato!"). Si controlla all'avvio e ogni 45 s.
export default function Notices({ enabled }: { enabled: boolean }) {
  const [list, setList] = useState<N[]>([]);
  useEffect(() => {
    if (!enabled || !supabaseConfigured) return;
    let dead = false;
    const load = async () => {
      try {
        const sb = await getSupabase();
        const r = await sb.from("classics_notifiche").select("id,title,body,kind").is("read_at", null).order("created_at", { ascending: true }).limit(5);
        if (!dead && r.data) setList(r.data as N[]);
      } catch { /* senza rete riproverà al prossimo giro */ }
    };
    void load();
    const t = setInterval(() => { if (document.visibilityState === "visible") void load(); }, 45000);
    const onVis = () => { if (document.visibilityState === "visible") void load(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { dead = true; clearInterval(t); document.removeEventListener("visibilitychange", onVis); };
  }, [enabled]);
  const cur = list[0];
  const close = async () => {
    if (!cur) return;
    setList((l) => l.slice(1));
    try { const sb = await getSupabase(); await sb.from("classics_notifiche").update({ read_at: new Date().toISOString() }).eq("id", cur.id); } catch { /* */ }
  };
  return <Overlay open={!!cur} onClose={close} title={cur?.title ?? ""}>
    {cur && <div className="notice px-6 pb-6 pt-4 text-center">
      <div className="notice-badge" aria-hidden="true"><Icon n={cur.kind === "tutor_approvato" ? "star" : "lock"} size={34} /></div>
      <h2 className="notice-title">{cur.title}</h2>
      <p className="notice-body">{cur.body}</p>
      <button className="notice-ok" onClick={close}>{cur.kind === "tutor_approvato" ? "Ok, si parte!" : "Ho capito"}</button>
    </div>}
  </Overlay>;
}
