import type { Dispatch, SetStateAction } from "react";
import type { State } from "./store";
const W = 7 * 86400000;
export default function ErrorBook({ s, setS, go }: { s: State; setS: Dispatch<SetStateAction<State>>; go: (t: string) => void }) {
  const e = s.errors, now = Date.now();
  if (!e.length) return <section className="rounded-xl border p-4 text-sm">Quaderno degli errori vuoto: si riempie con gli errori reali di lezioni, trainer e correzioni.</section>;
  const cats = Object.entries(e.reduce<Record<string, number>>((a, x) => ({ ...a, [x.cat]: (a[x.cat] ?? 0) + 1 }), {})).sort((a, b) => b[1] - a[1]);
  const rep = Object.entries(e.reduce<Record<string, number>>((a, x) => { const k = x.note.split(" — ")[0]; return { ...a, [k]: (a[k] ?? 0) + 1 }; }, {})).filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const cur = e.filter((x) => now - x.at < W).length, prev = e.filter((x) => now - x.at >= W && now - x.at < 2 * W).length, max = cats[0][1];
  return (
    <section className="space-y-3 rounded-xl border p-4 text-sm">
      <h2 className="font-semibold">Quaderno degli errori ({e.length})</h2>
      {cats.map(([c, n]) => <div key={c}><div className="flex justify-between"><span>{c}</span><span>{n}</span></div><div className="h-1.5 rounded bg-zinc-200 dark:bg-zinc-700"><div className="h-1.5 rounded" style={{ width: `${(n / max) * 100}%`, background: "var(--accent)" }} /></div></div>)}
      <p>Ultimi 7 giorni: {cur} errori · 7 giorni precedenti: {prev}{prev > 0 && (cur < prev ? " (in calo)" : cur > prev ? " (in aumento)" : " (invariato)")}</p>
      {rep.length > 0 && <div><b>Errori che si ripetono</b>{rep.map(([k, n]) => <p key={k}>{n}× {k}</p>)}</div>}
      <button onClick={() => go("Grammar Lab")} className="rounded-lg border px-3 py-1.5">Esercizi mirati: Trainer</button>
      <ul className="space-y-1">{[...e].reverse().slice(0, 15).map((x) => <li key={x.id} className="flex justify-between gap-2 border-b py-1"><span><i>{x.cat}</i>: {x.note}</span><button className="px-2" aria-label="Chiedi a Gramma" onClick={() => { setS((p) => ({ ...p, botDraft: { bot: "gramm", text: `Spiegami questo errore e dammi due esercizi mirati: ${x.note}` } })); go("Grammar Lab"); }}>💬</button><button className="opacity-60" onClick={() => setS((p) => ({ ...p, errors: p.errors.filter((y) => y.id !== x.id) }))}>✕</button></li>)}</ul>
    </section>);
}
