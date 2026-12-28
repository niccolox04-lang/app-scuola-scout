// Dopo il login: chiede la sezione (A–H). Non si puo' chiudere ne' saltare; la scelta viene salvata su Supabase.
import { useEffect, useState } from "react";
import { getSupabase } from "./storage/client";
import Overlay from "./ui/Overlay";

const SECTIONS = ["A", "B", "C", "D", "E", "F", "G", "H"] as const;

export default function ClassGate({ uid }: { uid: string }) {
  const [need, setNeed] = useState<boolean | null>(null), [busy, setBusy] = useState<string | null>(null), [err, setErr] = useState("");
  useEffect(() => {
    let dead = false;
    (async () => {
      try {
        const sb = await getSupabase();
        const r = await sb.from("mio_profilo").select("sezione").eq("id", uid).maybeSingle();
        if (!dead && !r.error) setNeed(!r.data?.sezione);
      } catch { if (!dead) setErr("Controllo non riuscito: ricarica la pagina."); }
    })();
    return () => { dead = true; };
  }, [uid]);
  const pick = async (sec: string) => {
    setBusy(sec); setErr("");
    try {
      const sb = await getSupabase();
      const r = await sb.from("mio_profilo").update({ sezione: sec }).eq("id", uid);
      if (r.error) throw r.error;
      setNeed(false);
    } catch { setErr("Non sono riuscito a salvare la sezione. Riprova."); }
    setBusy(null);
  };
  if (!need) return null;
  return <Overlay open onClose={() => { /* non chiudibile */ }} title="Di che classe sei?">
    <div className="space-y-4 px-5 pb-5 text-sm">
      <p className="m-0">Scegli la tua sezione. Serve per adattare percorso, gruppi e ripetizioni alla tua classe. Non può essere saltata: puoi cambiarla solo chiedendo al gestore.</p>
      <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Sezione">
        {SECTIONS.map((s) => <button key={s} role="radio" aria-checked={false} disabled={!!busy} onClick={() => pick(s)}
          className="text-lg font-bold py-3" style={{ fontFamily: "var(--font-serif)" }}>{busy === s ? "…" : s}</button>)}
      </div>
      {err && <p role="alert" className="m-0" style={{ color: "#c0475b" }}>{err}</p>}
    </div>
  </Overlay>;
}
