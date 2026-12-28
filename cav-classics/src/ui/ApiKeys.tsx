import { useEffect, useState } from "react";
import { getSupabase, supabaseConfigured } from "../storage/client";
import { toast } from "./fx";

const NAMES: Record<string, string> = { groq: "Groq", gemini: "Google Gemini", cerebras: "Cerebras", openrouter: "OpenRouter", mistral: "Mistral", nvidia: "NVIDIA NIM", kilo: "Kilo Code", zai: "Z.ai", github: "GitHub Models", agnes: "Agnes AI", axforge: "AxForge", cohere: "Cohere" };
type Row = { provider: string; key_last4: string; updated_at: string };
const bearer = async () => { try { return (await (await getSupabase()).auth.getSession()).data.session?.access_token ?? ""; } catch { return ""; } };

// Chiavi API personali (facoltative): i tutor AI le usano per prime. Cifrate sul server, mai mostrate di nuovo.
export default function ApiKeys({ signedIn }: { signedIn: boolean }) {
  const [rows, setRows] = useState<Row[] | null>(null), [draft, setDraft] = useState<Record<string, string>>({}), [busy, setBusy] = useState<string | null>(null), [err, setErr] = useState("");
  const load = async () => {
    const t = await bearer(); if (!t) return;
    const r = await fetch("/api/keys", { headers: { Authorization: `Bearer ${t}` } });
    if (!r.ok) { setErr(r.status === 503 ? "Il salvataggio delle chiavi non è ancora attivo su questo sito." : "Non riesco a caricare le chiavi."); setRows([]); return; }
    setRows(await r.json()); setErr("");
  };
  useEffect(() => { if (signedIn && supabaseConfigured) void load(); }, [signedIn]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = async (p: string) => {
    const k = (draft[p] ?? "").trim(); if (k.length < 8) return;
    setBusy(p); const t = await bearer();
    const r = await fetch("/api/keys", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${t}` }, body: JSON.stringify({ provider: p, key: k }) });
    setBusy(null);
    if (!r.ok) { toast("Chiave non salvata: controlla che sia copiata per intero.", "err"); return; }
    setDraft((d) => ({ ...d, [p]: "" })); toast(`Chiave ${NAMES[p]} salvata`, "ok"); void load();
  };
  const remove = async (p: string) => {
    if (!confirm(`Rimuovere la chiave ${NAMES[p]}?`)) return;
    setBusy(p); const t = await bearer();
    await fetch("/api/keys", { method: "DELETE", headers: { "Content-Type": "application/json", Authorization: `Bearer ${t}` }, body: JSON.stringify({ provider: p }) });
    setBusy(null); void load();
  };
  if (!signedIn) return null;
  return <section className="rounded-xl p-4 text-sm" aria-label="Le tue chiavi AI">
    <h2 className="m-0 text-lg">Le tue chiavi AI</h2>
    <p className="mb-3 mt-1" style={{ color: "var(--muted)" }}>Facoltativo. Se inserisci una tua chiave gratuita, i tutor la usano per primi. Le richieste e gli eventuali costi restano sul tuo account del provider. La chiave è cifrata sul server: dopo il salvataggio non viene più mostrata. Se è sbagliata o esaurita, i tutor passano alle chiavi del sito.</p>
    {err && <p role="status" className="mb-2" style={{ color: "#c0475b" }}>{err}</p>}
    {rows === null && <div className="tut-skel" style={{ height: 80 }} />}
    {rows !== null && <div className="grid gap-2">{Object.keys(NAMES).map((p) => {
      const r = rows.find((x) => x.provider === p);
      return <div key={p} className="flex flex-wrap items-center gap-2 rounded-lg p-2" style={{ border: "1px solid var(--line)" }}>
        <b className="min-w-[8.5rem]">{NAMES[p]}</b>
        {r ? <>
          <span className="tag" aria-label={`Chiave salvata che termina con ${r.key_last4}`}>•••• {r.key_last4}</span>
          <button className="ml-auto text-xs" disabled={busy === p} onClick={() => remove(p)} style={{ color: "#c0475b" }}>Rimuovi</button>
        </> : <>
          <input type="password" autoComplete="off" spellCheck={false} value={draft[p] ?? ""} onChange={(e) => setDraft({ ...draft, [p]: e.target.value })} placeholder="Incolla la chiave" aria-label={`Chiave ${NAMES[p]}`} className="min-w-[10rem] flex-1 px-2 py-1" />
          <button className="px-3 py-1" disabled={busy === p || (draft[p] ?? "").trim().length < 8} onClick={() => save(p)}>{busy === p ? "…" : "Salva"}</button>
        </>}
      </div>; })}</div>}
  </section>;
}
