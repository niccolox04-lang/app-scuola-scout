import { useEffect, useMemo, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import { tables } from "./grammar";
import { buildSets, toLesson, type ExSet } from "./exercises/sets";
import { Runner } from "./Path";
import Vocab from "./Vocab";
import Bot from "./Bot";
import SubTabs from "./ui/SubTabs";
import { copyText } from "./ui/copy";
import type { Lesson } from "./content/types";
import type { State } from "./store";

type Props = { s: State; setS: Dispatch<SetStateAction<State>>; go?: (t: string) => void };
const TAB_KEY = "cav-grammar-tab";

function Tables({ s }: { s: State }) {
  const list = tables.filter((t) => t.lang === s.lang);
  const [id, setId] = useState(""), [hr, setHr] = useState(-1), [hc, setHc] = useState(-1);
  const t = list.find((x) => x.id === id) ?? list[0];
  if (!t) return <p className="text-sm">Nessuna tabella per questa lingua.</p>;
  const asText = [t.title, t.cols.join("\t"), ...t.rows.map((r, i) => [r, ...t.cells[i]].join("\t")), t.note].filter(Boolean).join("\n");
  return <div className="space-y-3">
    <div className="flex flex-wrap items-center gap-2 no-print">
      <select value={t.id} onChange={(e) => { setId(e.target.value); setHr(-1); setHc(-1); }} className="min-w-0 flex-1 px-3 py-2">{list.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</select>
      <button onClick={() => copyText(asText)}>Copia tabella</button>
      <button onClick={() => window.print()}>🖨 Stampa</button>
    </div>
    <div className="overflow-x-auto"><table className="w-full border-collapse text-sm">
      <thead><tr><th />{t.cols.map((c, j) => <th key={c} onClick={() => setHc(hc === j ? -1 : j)} className="cursor-pointer border px-2 py-1" style={hc === j ? { background: "var(--accent)", color: "#fff" } : {}}>{c}</th>)}</tr></thead>
      <tbody>{t.rows.map((r, i) => <tr key={r}><th onClick={() => setHr(hr === i ? -1 : i)} className="cursor-pointer border px-2 py-1 text-left" style={hr === i ? { background: "var(--accent)", color: "#fff" } : {}}>{r}</th>
        {t.cells[i].map((c, j) => <td key={j} className="border px-2 py-1 text-center" style={hr === i || hc === j ? { background: "color-mix(in srgb, var(--accent) 15%, transparent)" } : {}}>{c}</td>)}</tr>)}</tbody>
    </table></div>
    {t.note && <p className="text-sm opacity-70">{t.note}</p>}
    <p className="text-xs opacity-60 no-print">Clicca una riga o una colonna per evidenziarla.</p>
  </div>;
}

function Exercises({ s, setS }: Props) {
  const sets = useMemo(() => buildSets(s.lang), [s.lang]);
  const [open, setOpen] = useState<Lesson | null>(null);
  const groups = useMemo(() => { const g: Record<string, ExSet[]> = {}; sets.forEach((x) => { (g[x.table] ??= []).push(x); }); return Object.entries(g); }, [sets]);
  const titleOf = (table: string) => tables.find((t) => t.id === table)?.title ?? table;
  if (open) return <Runner lesson={open} s={s} setS={setS} close={() => setOpen(null)} />;
  const doneN = sets.filter((x) => s.done[x.id]).length;
  return <div className="space-y-4">
    <p className="text-sm" style={{ color: "var(--muted)" }}>{sets.length} esercitazioni ricavate dalle tabelle verificate: {doneN} completate. Ogni risposta corretta vale XP solo la prima volta.</p>
    {groups.map(([table, list]) => <section key={table} className="rounded-xl p-4">
      <h3 className="m-0 mb-2 text-base">{titleOf(table)}</h3>
      <div className="grid gap-2 sm:grid-cols-2">{list.map((x) => {
        const d = s.done[x.id];
        return <button key={x.id} onClick={() => setOpen(toLesson(x))} className="flex items-center justify-between text-left">
          <span>{x.title.replace(titleOf(table) + " · ", "")}</span>
          <span className="text-xs" style={{ color: d ? "#2fa56f" : "var(--muted)" }}>{d ? `✓ ${d.correct}/${d.total}` : "da fare"}</span></button>;
      })}</div>
    </section>)}
  </div>;
}

export default function GrammarLab(p: Props) {
  const [m, setM] = useState<"bot" | "tab" | "ex" | "voc">(() => { try { return (sessionStorage.getItem(TAB_KEY) as "bot" | "tab" | "ex" | "voc") || "bot"; } catch { return "bot"; } });
  useEffect(() => { try { sessionStorage.setItem(TAB_KEY, m); } catch { /* */ } }, [m]);
  useEffect(() => { if (p.s.botDraft?.bot === "gramm") setM("bot"); }, [p.s.botDraft]);
  return <div className="space-y-3">
    <SubTabs items={[["bot", "Gramma"], ["ex", "Esercitazioni"], ["tab", "Tabelle"], ["voc", "Vocabolario"]] as const} value={m} onChange={setM} />
    {m === "bot" && <Bot kind="gramm" s={p.s} setS={p.setS} go={p.go} />}
    {m === "ex" && <Exercises {...p} />}
    {m === "tab" && <Tables s={p.s} />}
    {m === "voc" && <Vocab s={p.s} setS={p.setS} />}
  </div>;
}
