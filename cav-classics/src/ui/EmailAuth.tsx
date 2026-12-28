import { useState } from "react";
import type { Sync } from "../storage/useSync";
import { ALLOWED_EMAIL_DOMAINS } from "../legal/config";
import { LegalLinks } from "../Legal";

const MSG: [RegExp, string][] = [
  [/Invalid login credentials/i, "Email o password non corrette. Se non hai ancora un account, usa «Registrati»."],
  [/Email not confirmed/i, "Devi prima confermare l'email: apri il link che ti abbiamo inviato."],
  [/already registered|already exists/i, "Esiste già un account con questa email: accedi."],
  [/Password should be at least/i, "La password deve avere almeno 8 caratteri."],
  [/rate limit|too many/i, "Troppi tentativi: riprova tra qualche minuto."],
];
export const domainOk = (email: string) =>
  ALLOWED_EMAIL_DOMAINS.length === 0 || ALLOWED_EMAIL_DOMAINS.some((d) => email.trim().toLowerCase().endsWith("@" + d.toLowerCase()));

export default function EmailAuth({ sync }: { sync: Sync }) {
  const [mode, setMode] = useState<"in" | "up">("in"), [e, setE] = useState(""), [p, setP] = useState(""), [p2, setP2] = useState("");
  const [age, setAge] = useState(false), [ok, setOk] = useState(false), [busy, setBusy] = useState(false), [local, setLocal] = useState("");
  const up = mode === "up";
  const canSubmit = e.includes("@") && p.length >= (up ? 8 : 6) && (!up || (p2.length > 0 && age && ok));
  const submit = async () => {
    setLocal("");
    if (up && p !== p2) { setLocal("Le due password non coincidono."); return; }
    if (up && !domainOk(e)) { setLocal(`Usa la tua email istituzionale (${ALLOWED_EMAIL_DOMAINS.map((d) => "@" + d).join(" o ")}).`); return; }
    setBusy(true);
    try { if (up) await sync.signUp(e, p); else await sync.signIn(e, p); } finally { setBusy(false); }
  };
  const raw = sync.msg || "";
  const shown = local || (raw ? (MSG.find(([r]) => r.test(raw))?.[1] ?? raw) : "");
  const field = "w-full rounded-xl border px-3.5 py-2.5 text-sm";
  return (
    <div className="grid gap-2.5">
      <div className="flex gap-1 rounded-xl p-1" role="tablist" style={{ background: "var(--surface-2)" }}>
        {(["in", "up"] as const).map((m) => <button key={m} role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setLocal(""); }} className="flex-1 rounded-lg py-1.5 text-sm font-semibold" style={mode === m ? { background: "var(--accent)", color: "#fff" } : {}}>{m === "in" ? "Accedi" : "Registrati"}</button>)}
      </div>
      <label className="grid gap-1 text-xs" style={{ color: "var(--muted)" }}>{up ? "Email istituzionale" : "Email"}
        <input className={field} type="email" value={e} onChange={(x) => setE(x.target.value)} autoComplete="email" /></label>
      <label className="grid gap-1 text-xs" style={{ color: "var(--muted)" }}>Password {up && "(almeno 8 caratteri)"}
        <input className={field} type="password" value={p} onChange={(x) => setP(x.target.value)} autoComplete={up ? "new-password" : "current-password"} /></label>
      {up && <label className="grid gap-1 text-xs" style={{ color: "var(--muted)" }}>Conferma password
        <input className={field} type="password" value={p2} onChange={(x) => setP2(x.target.value)} autoComplete="new-password" /></label>}
      {up && <>
        <label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={age} onChange={(x) => setAge(x.target.checked)} className="mt-0.5" /><span>Ho almeno 14 anni.</span></label>
        <label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={ok} onChange={(x) => setOk(x.target.checked)} className="mt-0.5" /><span>Accetto i <a href="#termini" target="_blank" rel="noreferrer" className="underline">Termini</a> e l'<a href="#privacy" target="_blank" rel="noreferrer" className="underline">Informativa</a>. Ti invieremo un'email per confermare l'indirizzo.</span></label>
      </>}
      <button disabled={!canSubmit || busy} onClick={submit} className="rounded-xl px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50" style={{ background: "var(--accent)" }}>{busy ? "…" : up ? "Crea l'account" : "Accedi"}</button>
      {shown && <p role="status" className="rounded-lg px-3 py-2 text-sm" style={{ background: "var(--surface-2)" }}>{shown}</p>}
      <p className="text-xs" style={{ color: "var(--muted)" }}><LegalLinks /></p>
    </div>);
}
