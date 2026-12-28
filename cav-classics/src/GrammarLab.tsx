import { useEffect, useMemo, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import { tables } from "./grammar";
import Vocab from "./Vocab";
import Bot from "./Bot";
import type { State } from "./store";

type Props = { s: State; setS: Dispatch<SetStateAction<State>>; go?: (t: string) => void };
const norm = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/ς/g, "σ").replace(/\(ν\)|\(n\)/g, "").trim();

function Tables({ s }: { s: State }) {
  const list = tables.filter((t) => t.lang === s.lang);
  const [id, setId] = useState(""), [hr, setHr] = useState(-1), [hc, setHc] = useState(-1);
  const t = list.find((x) => x.id === id) ?? list[0];
  if (!t) return <p className="text-sm">Nessuna tabella per questa lingua.</p>;
  return (
    <div className="space-y-3">
      <select value={t.id} onChange={(e) => { setId(e.target.value); setHr(-1); setHc(-1); }} className="w-full rounded-lg border bg-transparent px-3 py-2">{list.map((x) => <option key={x.id} value={x.id} className="text-black">{x.title}</option>)}</select>
      <div className="overflow-x-auto"><table className="w-full border-collapse text-sm">
        <thead><tr><th />{t.cols.map((c, j) => <th key={c} onClick={() => setHc(hc === j ? -1 : j)} className="cursor-pointer border px-2 py-1" style={hc === j ? { background: "var(--accent)", color: "#fff" } : {}}>{c}</th>)}</tr></thead>
        <tbody>{t.rows.map((r, i) => <tr key={r}><th onClick={() => setHr(hr === i ? -1 : i)} className="cursor-pointer border px-2 py-1 text-left" style={hr === i ? { background: "var(--accent)", color: "#fff" } : {}}>{r}</th>
          {t.cells[i].map((c, j) => <td key={j} className="border px-2 py-1 text-center" style={hr === i || hc === j ? { background: "color-mix(in srgb, var(--accent) 15%, transparent)" } : {}}>{c}</td>)}</tr>)}</tbody>
      </table></div>
      {t.note && <p className="text-sm opacity-70">{t.note}</p>}
      <p className="text-xs opacity-60">Clicca su una riga o colonna per evidenziarla. Tabelle scritte a mano e limitate ai paradigmi regolari presenti.</p>
    </div>);
}

type Q = { t: string; r: number; c: number };
function Trainer({ s, setS }: Props) {
  const list = useMemo(() => tables.filter((t) => t.lang === s.lang), [s.lang]);
  const pick = (): Q | null => { if (!list.length) return null; const t = list[Math.floor(Math.random() * list.length)]; return { t: t.id, r: Math.floor(Math.random() * t.rows.length), c: Math.floor(Math.random() * t.cols.length) }; };
  const [q, setQ] = useState<Q | null>(pick), [a, setA] = useState(""), [res, setRes] = useState<boolean | null>(null), [n, setN] = useState({ ok: 0, tot: 0 });
  const tb = q && list.find((x) => x.id === q.t);
  if (!q || !tb) return <p className="text-sm">Nessuna tabella per questa lingua.</p>;
  const sol = tb.cells[q.r][q.c];
  const check = () => {
    if (!a.trim()) return;
    const right = norm(a) === norm(sol);
    setRes(right); setN((x) => ({ ok: x.ok + (right ? 1 : 0), tot: x.tot + 1 }));
    if (!right) setS((p) => ({ ...p, errors: [...p.errors, { id: `gt:${tb.id}:${q.r}:${q.c}:${Date.now()}`, cat: "morfologia", note: `${tb.title}, ${tb.rows[q.r]} ${tb.cols[q.c]}: ${sol}`, at: Date.now() }].slice(-300) }));
  };
  return (
    <div className="space-y-3">
      <p className="text-sm opacity-70">Punteggio: {n.ok}/{n.tot} (il trainer non assegna XP, per evitare ripetizioni meccaniche).</p>
      <p className="font-medium">{tb.title} — {tb.rows[q.r]}, {tb.cols[q.c]}?</p>
      <input value={a} disabled={res !== null} onChange={(e) => setA(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (res === null ? check() : (setQ(pick()), setA(""), setRes(null)))} className="w-full rounded-lg border bg-transparent px-3 py-2" />
      {res !== null && <p className={`rounded-lg p-3 text-sm ${res ? "bg-green-100 text-green-900" : "bg-red-100 text-red-900"}`}>{res ? "Corretto." : `Non corretto. Forma esatta: ${sol}.`} Il controllo ignora accenti e macron.</p>}
      <button onClick={() => res === null ? check() : (setQ(pick()), setA(""), setRes(null))} className="rounded-lg px-4 py-2 text-white" style={{ background: "var(--accent)" }}>{res === null ? "Verifica" : "Prossima"}</button>
    </div>);
}

import SubTabs from "./ui/SubTabs";
export default function GrammarLab(p: Props) {
  const [m, setM] = useState<"bot" | "tab" | "tr" | "voc" | "syn">("bot");
  useEffect(() => { if (p.s.botDraft?.bot === "gramm") setM("bot"); }, [p.s.botDraft]);
  return <div className="space-y-3"><SubTabs items={[["bot", "Gramma"], ["tab", "Tabelle"], ["voc", "Vocabolario"]] as const} value={m} onChange={setM} />{m === "bot" ? <Bot kind="gramm" s={p.s} setS={p.setS} go={p.go} /> : m === "tab" ? <Tables s={p.s} /> : <Vocab {...p} />}</div>;
}
