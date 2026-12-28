import { useEffect, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import authors from "./discover/authors.json";
import Bot from "./Bot";
import SubTabs from "./ui/SubTabs";
import { openBot, type State } from "./store";

type Props = { s: State; setS: Dispatch<SetStateAction<State>>; go: (t: string) => void };
// Brani originali verificati: da qui partono Traduzione, Gramma e Lectio.
function Brani({ s, setS, go }: Props) {
  const list = authors.filter((a) => a.lang === s.lang), L = (a: { lang: string }) => a.lang as "grc" | "lat";
  return <div className="space-y-3">{list.map((a) => <div key={a.id} className="rounded-xl space-y-2 p-4 text-sm"><p><b>{a.name}</b> <span className="opacity-60">· {a.period}</span></p>
    {a.passages.map((p) => { const ctx = { lang: L(a), title: `${a.name}, ${p.title}`, text: p.text };
      return <div key={p.title} className="rounded-lg p-3" style={{ background: "color-mix(in srgb, var(--accent) 8%, transparent)" }}><p className="font-semibold">{p.title}</p><p className="whitespace-pre-wrap">{p.text}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <button className="px-2 py-1" onClick={() => { setS((x) => ({ ...x, lang: L(a), draft: { lang: L(a), text: p.text }, ctx })); go("Translation Studio"); }}>✍️ Traduci</button>
          <button className="px-2 py-1" onClick={() => { setS((x) => ({ ...x, lang: L(a), ctx })); openBot(setS, "lett", `Parlami di ${a.name} e inquadra questo brano (${p.title}): contesto, stile e lessico notevole.`); go("Discover"); }}>📚 Lectio</button>
          <button className="px-2 py-1" onClick={() => { setS((x) => ({ ...x, lang: L(a), ctx })); openBot(setS, "gramm", `Analizza la grammatica di questo brano (${p.title}): costruzioni principali e forme da riconoscere.`); go("Grammar Lab"); }}>💬 Gramma</button></div></div>; })}</div>)}
    <p className="text-xs opacity-60">Testi originali in pubblico dominio, pochi versi. Biografie, etimologie, metrica e retorica: chiedili a Lectio.</p></div>;
}
export default function Discover(p: Props) {
  const [m, setM] = useState<"l" | "b">("l");
  useEffect(() => { if (p.s.botDraft?.bot === "lett") setM("l"); }, [p.s.botDraft]);
  return <div className="space-y-3"><SubTabs items={[["l", "Lectio"], ["b", "Brani"]] as const} value={m} onChange={setM} />{m === "l" ? <Bot kind="lett" s={p.s} setS={p.setS} go={p.go} /> : <Brani {...p} />}</div>;
}
