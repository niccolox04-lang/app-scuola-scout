import { useState } from "react";
import type { Sync } from "./storage/useSync";
import { BACKUP_KEY } from "./storage/useSync";
import type { State } from "./store";
import Overlay from "./ui/Overlay";
import { Icon } from "./ui/Logo";
import EmailAuth from "./ui/EmailAuth";
import { toast } from "./ui/fx";

const LBL: Record<string, string> = { loading: "Controllo…", off: "Cloud non configurato", "signed-out": "Non connesso", syncing: "Sincronizzazione…", ok: "Sincronizzato", error: "Errore" };
const field = "w-full px-3.5 py-2.5 text-sm";

export function Avatar({ sync, size = 32 }: { sync: Sync; size?: number }) {
  const ini = (sync.name || sync.email || "?").trim()[0]?.toUpperCase() ?? "?";
  return <span className="grid place-items-center rounded-full font-semibold text-white" style={{ width: size, height: size, background: "var(--accent)", fontSize: size * 0.42 }}>{ini}</span>;
}

// Accesso solo con email e password (niente login social)
function AuthForm({ sync }: { sync: Sync }) {
  if (sync.status === "off") return <div className="space-y-3 p-5 text-sm"><p>L'accesso con account non è attivo su questa installazione. I dati restano in questo browser.</p></div>;
  return <div className="p-5"><EmailAuth sync={sync} /></div>;
}

// Finestra di accesso (si apre dal pulsante in alto)
export function AuthSheet({ open, onClose, sync }: { open: boolean; onClose: () => void; sync: Sync }) {
  return <Overlay open={open} onClose={onClose} title={sync.email ? "Il tuo account" : "Accedi o crea un account"}>{sync.email ? <Signed sync={sync} onClose={onClose} /> : <AuthForm sync={sync} />}</Overlay>;
}

function Signed({ sync, onClose }: { sync: Sync; onClose?: () => void }) {
  return (
    <div className="space-y-4 p-5">
      <div className="flex items-center gap-3"><Avatar sync={sync} size={48} /><div className="min-w-0"><p className="truncate font-semibold">{sync.email}</p><p className="text-xs" style={{ color: "var(--muted)" }}>{LBL[sync.status]}</p></div></div>
      {sync.msg && <p role="status" className="rounded-lg px-3 py-2 text-sm" style={{ background: "var(--surface-2)" }}>{sync.msg}</p>}
      <div className="flex gap-2">
        <button onClick={() => { void sync.syncNow(); toast("Sincronizzazione avviata"); }} className="flex-1 rounded-xl border px-3 py-2 text-sm font-semibold" style={{ borderColor: "var(--line)" }}>Sincronizza ora</button>
        <button onClick={() => { void sync.signOut(); onClose?.(); }} className="flex items-center gap-1.5 rounded-xl border px-3 py-2 text-sm font-semibold" style={{ borderColor: "var(--line)" }}><Icon n="logout" size={15} />Esci</button>
      </div>
    </div>);
}

// Scheda nel Profilo: account + backup
export default function Account({ sync, s, replace, openAuth }: { sync: Sync; s: State; replace: (n: State) => void; openAuth: () => void }) {
  const [m, setM] = useState("");
  const exp = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(s, null, 1)], { type: "application/json" })); a.download = `cav-classics-backup-${new Date().toISOString().slice(0, 10)}.json`; a.click(); toast("Backup esportato", "ok"); };
  const imp = async (f: File) => {
    try { const d = JSON.parse(await f.text()); if (!d || typeof d !== "object" || !d.xp || !Array.isArray(d.errors)) throw new Error("File non valido"); if (!confirm("Sostituire i dati attuali con quelli del backup? Una copia degli attuali verrà conservata.")) return;
      try { localStorage.setItem(BACKUP_KEY, JSON.stringify(s)); } catch { /* quota */ } replace({ ...d, updatedAt: Date.now() }); setM("Backup importato."); toast("Backup importato", "ok"); } catch { setM("File di backup non valido."); }
  };
  return (
    <section className="space-y-3 text-sm">
      <div className="flex items-center justify-between gap-3 p-4 pb-0"><h2 className="m-0">Account e backup</h2><span className="rounded-full px-2.5 py-0.5 text-xs font-semibold" style={{ background: "var(--surface-2)", color: sync.status === "ok" ? "#2fa56f" : "var(--muted)" }}>{LBL[sync.status]}</span></div>
      {sync.email ? <Signed sync={sync} /> : <div className="space-y-3 px-4 pb-1">
        <p style={{ color: "var(--muted)" }}>{sync.status === "off" ? "Accesso con account non ancora attivo: i dati restano in questo browser." : "Accedi con email e password per sincronizzare i progressi tra dispositivi."}</p>
        <button onClick={openAuth} className="rounded-xl px-4 py-2 font-semibold text-white" style={{ background: "var(--accent)", border: 0 }}>{sync.status === "off" ? "Come attivarlo" : "Accedi o registrati"}</button>
      </div>}
      <div className="flex flex-wrap gap-2 px-4"><button onClick={exp} className="rounded-lg border px-3 py-1.5">Esporta backup</button><label className="cursor-pointer rounded-lg border px-3 py-1.5">Importa backup<input type="file" accept="application/json" hidden onChange={(x) => x.target.files?.[0] && imp(x.target.files[0])} /></label></div>
      {m && <p role="status" className="px-4">{m}</p>}
      <p className="px-4 pb-4 text-xs opacity-60">Con più dispositivi vince lo stato modificato per ultimo; prima di ogni sostituzione si salva una copia locale di sicurezza.</p>
    </section>);
}
