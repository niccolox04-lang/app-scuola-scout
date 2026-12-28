// Quaderno degli errori: filtri per categoria, ricerca, andamento settimanale, ripasso con un clic.
import { useMemo, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import { openBot, type State } from "./store";
import { toast } from "./ui/fx";
import { copyText } from "./ui/copy";

const W = 7 * 864e5;
const CATS = ["morfologia", "sintassi", "lessico", "traduzione", "comprensione", "grammatica"] as const;

export default function ErrorBook({ s, setS, go }: { s: State; setS: Dispatch<SetStateAction<State>>; go: (t: string) => void }) {
  const [cat, setCat] = useState<string>(""), [q, setQ] = useState("");
  const all = s.errors, now = Date.now();
  const counts = useMemo(() => all.reduce<Record<string, number>>((a, e) => ({ ...a, [e.cat]: (a[e.cat] ?? 0) + 1 }), {}), [all]);
  const week = useMemo(() => ({
    now: all.filter((e) => now - e.at < W).length,
    before: all.filter((e) => now - e.at >= W && now - e.at < 2 * W).length,
  }), [all]); // eslint-disable-line react-hooks/exhaustive-deps
  const repeated = useMemo(() => {
    const m: Record<string, number> = {};
    all.forEach((e) => { const k = e.note.split(" — ")[0].slice(0, 90); m[k] = (m[k] ?? 0) + 1; });
    return Object.entries(m).filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]).slice(0, 5);
  }, [all]);
  const shown = all.filter((e) => (!cat || e.cat === cat) && (!q.trim() || e.note.toLowerCase().includes(q.trim().toLowerCase()))).slice().reverse();
  const max = Math.max(1, ...Object.values(counts));
  const forget = (id: string) => setS((p) => ({ ...p, errors: p.errors.filter((e) => e.id !== id) }));
  const clearAll = () => { if (confirm("Svuotare tutto il quaderno degli errori?")) { setS((p) => ({ ...p, errors: [] })); toast("Quaderno svuotato", "ok"); } };

  if (!all.length) return <section className="rounded-xl p-5 text-sm text-center space-y-2">
    <div className="text-3xl" aria-hidden="true">📓</div>
    <b>Il quaderno degli errori è vuoto</b>
    <p className="m-0" style={{ color: "var(--muted)" }}>Qui finiscono gli errori di lezioni, esercizi, quiz e traduzioni. Non serve sbagliare apposta: appena capita, lo trovi qui con la spiegazione.</p>
  </section>;

  return <section className="rounded-xl space-y-4 p-4 text-sm" aria-label="Quaderno degli errori">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="m-0 text-lg">Quaderno degli errori <span style={{ color: "var(--muted)" }}>({all.length})</span></h2>
      <div className="flex gap-2"><button onClick={() => copyText(all.map((e) => `• [${e.cat}] ${e.note}`).join("\n"))}>Copia</button><button onClick={clearAll} style={{ color: "#c0475b" }}>Svuota</button></div></div>

    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      <div className="rounded-lg p-2"><small style={{ color: "var(--muted)" }}>Ultimi 7 giorni</small><div className="text-xl font-bold">{week.now}</div></div>
      <div className="rounded-lg p-2"><small style={{ color: "var(--muted)" }}>7 giorni prima</small><div className="text-xl font-bold">{week.before}</div></div>
      <div className="rounded-lg p-2"><small style={{ color: "var(--muted)" }}>Andamento</small><div className="text-xl font-bold">{week.before === 0 ? "–" : week.now < week.before ? "↓ in calo" : week.now > week.before ? "↑ in aumento" : "= stabile"}</div></div>
      <div className="rounded-lg p-2"><small style={{ color: "var(--muted)" }}>Errori ricorrenti</small><div className="text-xl font-bold">{repeated.length}</div></div>
    </div>

    <div className="space-y-1">{CATS.filter((c) => counts[c]).map((c) => <button key={c} onClick={() => setCat(cat === c ? "" : c)} aria-pressed={cat === c} className="flex w-full items-center gap-2 text-left" style={{ border: 0, background: "none", boxShadow: "none", padding: ".2rem 0" }}>
      <span className="w-28 capitalize">{c}</span><span className="h-2 flex-1 overflow-hidden rounded-full" style={{ background: "var(--surface-2)" }}><span className="block h-2 rounded-full" style={{ width: `${(counts[c] / max) * 100}%`, background: "var(--accent)" }} /></span><b className="w-8 text-right">{counts[c]}</b></button>)}</div>

    {repeated.length > 0 && <div className="rounded-lg p-3" style={{ background: "color-mix(in oklab,#c0475b 9%,transparent)" }}>
      <b>Da ripassare di più</b>{repeated.map(([k, n]) => <p key={k} className="m-0 mt-1">{n}× {k}</p>)}</div>}

    <div className="flex flex-wrap gap-2"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca nel quaderno…" aria-label="Cerca" className="min-w-0 flex-1 px-3 py-2" />
      {cat && <button onClick={() => setCat("")}>Tutte le categorie</button>}</div>

    <ul className="space-y-2">{shown.slice(0, 40).map((e) => <li key={e.id} className="rounded-lg p-3" style={{ border: "1px solid var(--line)" }}>
      <div className="flex items-center justify-between gap-2"><span className="tag capitalize">{e.cat}</span><small style={{ color: "var(--muted)" }}>{new Date(e.at).toLocaleDateString("it")}</small></div>
      <p className="m-0 mt-2">{e.note}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <button onClick={() => { setS((p) => ({ ...p, botDraft: { bot: "gramm", text: `Spiegami questo errore con una regola chiara e due esercizi mirati: ${e.note}` } })); go("Grammar Lab"); }}>💬 Spiegamelo</button>
        <button onClick={() => { setS((p) => ({ ...p, botDraft: { bot: "gramm", text: `Fammi un quiz di 4 domande su questo argomento, per farmi ricordare: ${e.note}` } })); go("Grammar Lab"); }}>📝 Quiz mirato</button>
        <button onClick={() => forget(e.id)}>✓ Ricordato</button>
      </div>
    </li>)}</ul>
    {shown.length === 0 && <p className="m-0" style={{ color: "var(--muted)" }}>Nessun errore con questi filtri.</p>}
    {shown.length > 40 && <p className="m-0 text-xs" style={{ color: "var(--muted)" }}>Mostrati i 40 più recenti: usa la ricerca per trovarne altri.</p>}
  </section>;
}
