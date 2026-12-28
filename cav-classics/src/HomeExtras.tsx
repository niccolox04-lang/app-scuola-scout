import { slotsFor } from "./content";
import { today, type State } from "./store";
import { Bar } from "./ui/Bits";
import { Icon } from "./ui/Logo";

export default function HomeExtras({ s, go }: { s: State; go: (t: string) => void }) {
  const goal = s.profile?.dailyGoal ?? 20, got = s.xpLog?.[today()] ?? 0, list = slotsFor(s.lang, s.gen).map((v) => ({ id: v.slot.id, title: v.slot.title, unit: v.slot.unit, exercises: v.lesson?.exercises ?? [] })), next = list.find((l, i) => !s.done[l.id] && (i === 0 || s.done[list[i - 1].id]));
  const weak = (s.profile?.weak ?? "").toLowerCase().split(",").map((x) => x.trim()).filter(Boolean);
  const sug = list.filter((l) => !s.done[l.id] && weak.some((w) => `${l.unit} ${l.title}`.toLowerCase().includes(w)));
  const due = s.vocab.filter((v) => v.lang === s.lang && (v.due ?? 0) <= Date.now()).length;
  const tiles = [["Learning Path", "Percorso", "path", ""], ["Grammar Lab", due ? "Ripasso" : "Grammatica", "book", due ? `${due}` : ""], ["Translation Studio", "Traduci", "lang", ""], ["Discover", "Scopri", "compass", ""]] as const;
  return <div className="space-y-4">
    {next ? <button onClick={() => go("Learning Path")} className="group flex w-full items-center justify-between gap-3 rounded-2xl px-5 py-4 text-left text-white" style={{ background: "linear-gradient(135deg, var(--accent), color-mix(in oklab, var(--accent) 65%, #000))", border: 0, boxShadow: "0 16px 34px -16px var(--accent)" }}>
      <span className="min-w-0"><span className="block text-xs font-semibold opacity-80">Continua da dove eri</span><span className="block truncate font-serif text-xl font-semibold">{next.title}</span><span className="block text-xs opacity-80">{next.unit} · {next.exercises.length} esercizi</span></span>
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full transition-transform duration-300 group-hover:translate-x-1" style={{ background: "rgba(255,255,255,.18)" }}><Icon n="path" size={22} /></span>
    </button> : <section className="p-4 text-sm" style={{ color: "var(--muted)" }}>{list.length ? "Hai completato tutte le lezioni disponibili. Ripassa dal Grammar Lab o prova una verifica." : "Nessuna lezione disponibile per questa lingua."}</section>}
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
      {tiles.map(([k, l, ic, badge]) => <button key={k} onClick={() => go(k)} className="tile"><span className="tile-ic"><Icon n={ic} size={22} /></span><span className="text-sm font-semibold">{l}</span>{badge && <span className="tile-badge">{badge}</span>}</button>)}
    </div>
    <section className="space-y-2.5 p-4 text-sm">
      <div className="flex items-center justify-between"><b>Obiettivo di oggi</b><span className="tabular-nums" style={{ color: got >= goal ? "#2fa56f" : "var(--muted)" }}>{got}/{goal} XP</span></div>
      <Bar value={(got / goal) * 100} gold={got >= goal} />
      {sug.length > 0 && <p style={{ color: "var(--muted)" }}>Per recuperare: {sug.map((l) => l.title).join("; ")}</p>}
      {due > 0 && <p style={{ color: "var(--muted)" }}>Hai <b style={{ color: "var(--text)" }}>{due}</b> parole da ripassare nel vocabolario.</p>}
    </section>
  </div>;
}
