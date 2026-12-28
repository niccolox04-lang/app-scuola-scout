import { useEffect, useState } from "react";
import { getSupabase } from "../storage/client";
import { LEGAL_VERSION } from "../legal/config";
import Overlay from "./Overlay";

const flag = (uid: string) => `cav-consent:${LEGAL_VERSION}:${uid}`;
// Dopo l'accesso: richiede (una volta per versione dei documenti) la dichiarazione di eta' e l'accettazione di Termini e Informativa, e la registra su Supabase.
export default function ConsentGate({ email }: { email: string }) {
  const [need, setNeed] = useState(false), [age, setAge] = useState(false), [ok, setOk] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  useEffect(() => {
    let dead = false;
    (async () => {
      try {
        const sb = await getSupabase(), uid = (await sb.auth.getUser()).data.user?.id; if (!uid) return;
        try { if (localStorage.getItem(flag(uid)) === "1") return; } catch { /* */ }
        const r = await sb.from("consents").select("doc").eq("user_id", uid).eq("version", LEGAL_VERSION);
        if (dead || r.error) return; // se la rete non risponde non blocchiamo l'app: si riprova al prossimo avvio
        const docs = (r.data ?? []).map((x: { doc: string }) => x.doc);
        if (docs.includes("privacy") && docs.includes("termini")) { try { localStorage.setItem(flag(uid), "1"); } catch { /* */ } return; }
        setNeed(true);
      } catch { /* */ }
    })();
    return () => { dead = true; };
  }, [email]);
  const accept = async () => {
    setBusy(true); setErr("");
    try {
      const sb = await getSupabase(), uid = (await sb.auth.getUser()).data.user?.id; if (!uid) throw new Error("no user");
      const rows = ["privacy", "termini"].map((doc) => ({ user_id: uid, doc, version: LEGAL_VERSION, age_confirmed: true }));
      const { error } = await sb.from("consents").upsert(rows, { onConflict: "user_id,doc,version", ignoreDuplicates: true });
      if (error) throw error;
      try { localStorage.setItem(flag(uid), "1"); } catch { /* */ }
      setNeed(false);
    } catch { setErr("Non sono riuscito a registrare il consenso. Riprova."); }
    setBusy(false);
  };
  if (!need) return null;
  return <Overlay open onClose={() => { /* non chiudibile: serve l'accettazione */ }} title="Prima di iniziare">
    <div className="space-y-3 px-5 pb-5 text-sm">
      <p>Per usare CΛV Classics servono due conferme. Le registriamo sul tuo account come prova del consenso.</p>
      <label className="flex items-start gap-2"><input type="checkbox" checked={age} onChange={(e) => setAge(e.target.checked)} className="mt-1" /><span>Dichiaro di avere <b>almeno 14 anni</b>.</span></label>
      <label className="flex items-start gap-2"><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} className="mt-1" /><span>Ho letto e accetto i <a href="#termini" target="_blank" rel="noreferrer" className="underline">Termini di utilizzo</a> e l'<a href="#privacy" target="_blank" rel="noreferrer" className="underline">Informativa sulla privacy</a>.</span></label>
      {err && <p role="alert" style={{ color: "var(--bad, #c0392b)" }}>{err}</p>}
      <button className="btn w-full" disabled={!age || !ok || busy} onClick={accept}>{busy ? "…" : "Accetto e continuo"}</button>
      <p className="text-xs" style={{ color: "var(--muted)" }}>Se hai meno di 14 anni non puoi registrarti senza il consenso dei genitori.</p>
    </div></Overlay>;
}
