import { useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import { addWord, type State } from "./store";

type Props = { s: State; setS: Dispatch<SetStateAction<State>> };
const DAY = 86400000;
// Ripasso adattivo (stile SM-2): errore -> riparte e ripassa a breve; successo -> intervallo cresce con la facilità.
export function schedule(v: State["vocab"][number], grade: 0 | 1 | 2 | 3) {
  let ease = v.ease ?? 2.5, reps = v.reps ?? 0, iv = v.interval ?? 0;
  if (grade === 0) { ease = Math.max(1.3, ease - 0.2); reps = 0; return { ...v, ease, reps, interval: 0, due: Date.now() + 10 * 60000 }; }
  ease = Math.max(1.3, ease + (grade === 1 ? -0.15 : grade === 3 ? 0.15 : 0));
  iv = reps === 0 ? (grade === 3 ? 3 : 1) : reps === 1 ? (grade === 3 ? 6 : 3) : Math.round(iv * ease * (grade === 1 ? 0.8 : grade === 3 ? 1.3 : 1)) || 1;
  return { ...v, ease, reps: reps + 1, interval: iv, due: Date.now() + iv * DAY };
}

export default function Vocab({ s, setS }: Props) {
  const [rev, setRev] = useState(false), [shown, setShown] = useState(false), [l, setL] = useState(""), [t, setT] = useState(""), [list, setList] = useState(false);
  const mine = s.vocab.filter((v) => v.lang === s.lang);
  const due = mine.filter((v) => (v.due ?? 0) <= Date.now()).sort((a, b) => (a.due ?? 0) - (b.due ?? 0));
  const card = due[0], solid = mine.filter((v) => (v.interval ?? 0) >= 21).length;
  const grade = (g: 0 | 1 | 2 | 3) => { if (!card) return; setS((p) => ({ ...p, vocab: p.vocab.map((v) => v === card ? schedule(v, g) : v) })); setShown(false); };
  return (
    <div className="space-y-3">
      <p className="text-sm opacity-70">Parole: {mine.length} · da ripassare: {due.length} · consolidate (intervallo ≥ 21 giorni): {solid}</p>
      {card ? <div className="rounded-xl border p-4 text-center">
        <p className="text-2xl">{rev ? card.tr || "(senza traduzione)" : card.lemma}</p>
        {shown && <p className="mt-2 text-lg opacity-80">{rev ? card.lemma : card.tr || "(senza traduzione)"}</p>}
        {!shown ? <button onClick={() => setShown(true)} className="mt-3 rounded-lg px-4 py-2 text-white" style={{ background: "var(--accent)" }}>Mostra</button>
          : <div className="mt-3 flex flex-wrap justify-center gap-2 text-sm">{([[0, "Non so"], [1, "Difficile"], [2, "Bene"], [3, "Facile"]] as const).map(([g, n]) => <button key={g} onClick={() => grade(g)} className="rounded-lg border px-3 py-1.5">{n}</button>)}</div>}
      </div> : <p className="rounded-xl border border-dashed p-4 text-sm">{mine.length ? "Nessuna parola da ripassare ora." : "Vocabolario vuoto: aggiungi parole qui sotto, dalla sezione Traduzione o dall'Etimologia."}</p>}
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={rev} onChange={(e) => { setRev(e.target.checked); setShown(false); }} />Traduzione inversa (dall'italiano)</label>
      <div className="flex gap-2"><input value={l} onChange={(e) => setL(e.target.value)} placeholder="Lemma" className="w-1/2 rounded-lg border bg-transparent px-2 py-1" /><input value={t} onChange={(e) => setT(e.target.value)} placeholder="Traduzione" className="w-1/2 rounded-lg border bg-transparent px-2 py-1" />
        <button onClick={() => { if (l.trim()) { addWord(setS, s.lang, l.trim(), t.trim()); setL(""); setT(""); } }} className="rounded-lg border px-3">+</button></div>
      <button onClick={() => setList(!list)} className="text-sm underline">{list ? "Nascondi elenco" : "Mostra elenco"}</button>
      {list && <ul className="text-sm">{mine.map((v) => <li key={v.lemma} className="flex justify-between border-b py-1"><span>{v.lemma} — {v.tr}</span><button onClick={() => setS((p) => ({ ...p, vocab: p.vocab.filter((x) => x !== v) }))} className="opacity-60">✕</button></li>)}</ul>}
    </div>);
}
