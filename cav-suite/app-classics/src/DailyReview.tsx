// Ripasso del giorno: 5 parole in scadenza + l'ultimo errore da ricordare. Ogni voto aggiorna il ripasso (stesso algoritmo del Vocabolario).
import { useMemo, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import { schedule } from "./Vocab";
import type { State } from "./store";
import { toast } from "./ui/fx";

export default function DailyReview({ s, setS }: { s: State; setS: Dispatch<SetStateAction<State>> }) {
  const due = useMemo(() => s.vocab.filter((v) => v.lang === s.lang && (v.due ?? 0) <= Date.now()).sort((a, b) => (a.due ?? 0) - (b.due ?? 0)).slice(0, 5), [s.vocab, s.lang]); // eslint-disable-line react-hooks/exhaustive-deps
  const err = s.errors.length ? s.errors[s.errors.length - 1] : null;
  const [i, setI] = useState(0), [shown, setShown] = useState(false), [hits, setHits] = useState(0);
  const card = due[i];
  const grade = (g: 0 | 1 | 2 | 3) => {
    if (!card) return;
    setS((p) => ({ ...p, vocab: p.vocab.map((v) => (v.lang === card.lang && v.lemma === card.lemma ? schedule(v, g) : v)) }));
    if (g >= 2) setHits((h) => h + 1);
    setI(i + 1); setShown(false);
  };
  const forgetError = () => { if (!err) return; setS((p) => ({ ...p, errors: p.errors.filter((e) => e.id !== err.id) })); toast("Errore ricordato", "ok"); };

  if (!due.length && !err) return <section className="rounded-xl p-4 text-sm"><b>Ripasso di oggi</b><p className="m-0 mt-1" style={{ color: "var(--muted)" }}>Niente da ripassare adesso. Le parole tornano qui quando è il momento giusto: aggiungine dal Traduzione o dal Vocabolario.</p></section>;

  return <section className="rounded-xl space-y-3 p-4 text-sm" aria-label="Ripasso del giorno">
    <div className="flex items-center justify-between"><b className="text-base">Ripasso di oggi</b><span style={{ color: "var(--muted)" }}>{Math.min(i, due.length)}/{due.length} parole</span></div>
    {card && i < due.length && <div className="space-y-2 text-center">
      <p className="m-0 text-2xl" style={{ fontFamily: "var(--font-serif)" }}>{card.lemma}</p>
      {shown ? <>
        <p className="m-0" style={{ color: "var(--muted)" }}>{card.tr || "(senza traduzione)"}</p>
        <div className="flex flex-wrap justify-center gap-2">{([[0, "Non so"], [1, "Difficile"], [2, "Bene"], [3, "Facile"]] as const).map(([g, l]) => <button key={g} onClick={() => grade(g)}>{l}</button>)}</div>
      </> : <button onClick={() => setShown(true)} className="btn">Mostra</button>}
    </div>}
    {(!card || i >= due.length) && due.length > 0 && <p className="m-0">Ottimo: {hits} parole ricordate bene. Torna domani per le prossime.</p>}
    {err && <div className="rounded-lg p-3" style={{ background: "color-mix(in oklab,var(--accent) 8%,transparent)" }}>
      <small style={{ color: "var(--muted)" }}>Da ricordare · {err.cat}</small>
      <p className="m-0 mt-1">{err.note}</p>
      <button className="mt-2" onClick={forgetError}>Ricordato, togli dal quaderno</button>
    </div>}
  </section>;
}
