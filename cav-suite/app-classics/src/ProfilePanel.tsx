import type { Dispatch, SetStateAction } from "react";
import { rank, type Profile, type State } from "./store";
import { lessons } from "./content";
import { badges } from "./badges";
import { Heat } from "./ui/Daily";
import { Icon } from "./ui/Logo";
const E0: Profile = { schoolYear: "", done: "", weak: "", goals: "", dailyGoal: 20 };

export { badges };
export default function ProfilePanel({ s, setS }: { s: State; setS: Dispatch<SetStateAction<State>> }) {
  const p = s.profile ?? E0, set = (k: keyof Profile, v: string | number) => setS((x) => ({ ...x, profile: { ...(x.profile ?? E0), [k]: v } }));
  const f = (k: "schoolYear" | "done" | "weak" | "goals", l: string) => <label className="block text-xs font-semibold" style={{ color: "var(--muted)" }}>{l}<input value={p[k]} onChange={(e) => set(k, e.target.value)} className="mt-1 w-full px-3 py-2 text-sm font-normal" style={{ color: "var(--text)" }} /></label>;
  return <>
    <section className="space-y-3 p-4 text-sm"><h2 className="m-0">Profilo didattico</h2>
      {f("schoolYear", "Classe (es. 3° liceo classico)")}{f("done", "Argomenti affrontati (separati da virgola)")}{f("weak", "Argomenti da recuperare (es. terza declinazione, participio)")}{f("goals", "Obiettivi")}
      <label className="block">Obiettivo giornaliero (XP)<input type="number" min={10} step={10} value={p.dailyGoal} onChange={(e) => set("dailyGoal", Math.max(10, +e.target.value || 20))} className="mt-1 block w-24 px-3 py-2 text-sm font-normal" style={{ color: "var(--text)" }} /></label>
      <p className="text-xs opacity-60">Gli argomenti da recuperare guidano i suggerimenti in Home. Rango attuale: {rank(s.xp.lat + s.xp.grc).name} ({s.xp.lat + s.xp.grc} XP totali).</p></section>
    <Heat s={s} />
    <section className="p-4 text-sm"><div className="flex items-baseline justify-between"><h2 className="m-0">Medaglie</h2><span className="text-xs tabular-nums" style={{ color: "var(--muted)" }}>{badges(s).filter((b) => b[2]).length}/{badges(s).length}</span></div>
      <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">{badges(s).map(([n, c, ok, ic], i) => <li key={n} className="badge" data-on={ok} style={{ animationDelay: `${i * 40}ms` }}><span className="badge-ic"><Icon n={ic} size={20} fill={ok && ic === "flame"} /></span><span className="min-w-0"><b className="block truncate">{n}</b><span className="block text-xs" style={{ color: "var(--muted)" }}>{c}</span></span></li>)}</ul></section>
    <section className="p-4 text-sm"><h2 className="m-0 mb-2">Cronologia lezioni</h2>{Object.entries(s.done).sort((a, b) => b[1].at - a[1].at).slice(0, 8).map(([id, d]) => <p key={id} className="flex justify-between gap-3 border-t py-1.5" style={{ borderColor: "var(--line)" }}>{lessons.find((l) => l.id === id)?.title ?? id} · {d.correct}/{d.total} · {new Date(d.at).toLocaleDateString("it")}</p>)}{!Object.keys(s.done).length && <p className="opacity-70">Nessuna lezione completata.</p>}</section>
  </>;
}
