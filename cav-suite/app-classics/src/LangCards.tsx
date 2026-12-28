import type { Dispatch, SetStateAction } from "react";
import { SYLLABUS } from "./content";
import { rank, type Lang, type State } from "./store";
import { Bar } from "./ui/Bits";

const L: Record<Lang, { n: string; g: string }> = { lat: { n: "Latino", g: "Λ" }, grc: { n: "Greco antico", g: "Ω" } };
// Le due lingue affiancate: progresso, rango e accesso diretto alla prossima lezione.
export default function LangCards({ s, setS, go }: { s: State; setS: Dispatch<SetStateAction<State>>; go: (t: string) => void }) {
  return <div className="grid gap-3 sm:grid-cols-2" data-tour="langs">{(["lat", "grc"] as Lang[]).map((l) => {
    const slots = SYLLABUS.filter((x) => x.lang === l), done = slots.filter((x) => s.done[x.id]).length, r = rank(s.xp[l]), next = slots.find((x, k) => !s.done[x.id] && (k === 0 || s.done[slots[k - 1].id]));
    return <button key={l} className="langcard" data-lang={l} data-on={s.lang === l} onClick={() => { setS({ ...s, lang: l }); go("Learning Path"); }} aria-label={`${L[l].n}: ${done} lezioni su ${slots.length}`}>
      <span className="lc-glyph" aria-hidden="true">{L[l].g}</span>
      <span className="lc-body"><b>{L[l].n}</b><small>{r.name} · {s.xp[l]} XP</small><Bar value={(done / slots.length) * 100} /><small>{done}/{slots.length} lezioni{next ? ` · prossima: ${next.title}` : " · completato"}</small></span>
    </button>; })}</div>;
}
