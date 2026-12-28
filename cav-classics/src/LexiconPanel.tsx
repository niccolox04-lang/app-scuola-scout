// "Riscopri il lessico": dopo l'analisi di una versione, etimologia di alcune parole del testo (verificata dove ho dati scritti a mano, altrimenti AI dichiarata).
import { useEffect, useMemo, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import ety from "./discover/etymology.json";
import { askAI } from "./ai";
import { addWord, openBot, type Analysis, type EtyRec, type State } from "./store";
import { toast } from "./ui/fx";

type Item = { lemma: string; tr: string };
const nm = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/ς/g, "σ").trim();
const SKIP = /art|cong|prep|partic|pron|avverb|inter/i;
const seed = (lemma: string): EtyRec | null => {
  const k = nm(lemma);
  for (const e of ety) {
    const hit = nm(e.word) === k || e.parts.some((p) => nm(p.form) === k) || e.family.some((f) => nm(f) === k);
    if (hit) return { lemma, origin: `Elemento di «${e.word}»: ${e.origin}`, roots: e.parts.map((p) => ({ form: p.form, gloss: p.gloss })), certainty: /discuss/.test(e.status) ? "discussa" : "certa", italian: [e.word, ...e.family].slice(0, 6), note: e.note, verified: true };
  }
  return null;
};
export default function LexiconPanel({ s, setS, an, go }: { s: State; setS: Dispatch<SetStateAction<State>>; an: Analysis; go?: (t: string) => void }) {
  const key = (l: string) => `${s.lang}:${nm(l)}`;
  const cand = useMemo<Item[]>(() => {
    const seen = new Set<string>(), out: (Item & { i: number })[] = [];
    an.words.forEach((w, i) => { const lemma = (w.lemma || w.form || "").trim(); if (lemma.length < 4 || SKIP.test(w.pos || "") || seen.has(nm(lemma))) return; seen.add(nm(lemma)); out.push({ lemma, tr: w.translation || "", i }); });
    return out.sort((a, b) => b.lemma.length - a.lemma.length || a.i - b.i);
  }, [an]);
  const [page, setPage] = useState(0), [busy, setBusy] = useState(false), [fail, setFail] = useState("");
  const shown = cand.slice(page * 5, page * 5 + 5);
  useEffect(() => {
    const todo = shown.filter((it) => !s.ety?.[key(it.lemma)]);
    if (!todo.length) return;
    const fresh: Record<string, EtyRec> = {}, ask: Item[] = [];
    todo.forEach((it) => { const v = seed(it.lemma); if (v) fresh[key(it.lemma)] = v; else ask.push(it); });
    const save = () => setS((p) => { const all = { ...p.ety, ...fresh }, ks = Object.keys(all); if (ks.length > 250) ks.slice(0, ks.length - 200).forEach((k) => delete all[k]); return { ...p, ety: all }; });
    if (!ask.length) { save(); return; }
    let dead = false; setBusy(true); setFail("");
    askAI([{ role: "system", content: "Sei un filologo classico. Rispondi SOLO con JSON valido. Non inventare: se l'origine è oscura o controversa usa certainty 'discussa' e spiegalo." },
      { role: "user", content: `Per ciascuna parola ${s.lang === "grc" ? "greca" : "latina"} dai l'etimologia. Parole: ${ask.map((a) => `${a.lemma}${a.tr ? ` (${a.tr})` : ""}`).join("; ")}.\nJSON: {"items":[{"lemma":"","origin":"es. composto di…; dalla radice…","roots":[{"form":"","gloss":""}],"certainty":"certa|probabile|discussa","italian":["solo parole italiane realmente derivate"],"note":"breve, facoltativa"}]}` }], "deep", 1500).then((r) => {
      if (dead) return; setBusy(false);
      if (!r.ok) { setFail(r.error); save(); return; }
      try {
        const d = JSON.parse(r.text.slice(r.text.indexOf("{"), r.text.lastIndexOf("}") + 1));
        for (const x of Array.isArray(d.items) ? d.items : []) {
          const it = ask.find((a) => nm(a.lemma) === nm(String(x?.lemma ?? ""))); if (!it || typeof x.origin !== "string") continue;
          fresh[key(it.lemma)] = { lemma: it.lemma, origin: x.origin, roots: (Array.isArray(x.roots) ? x.roots : []).filter((r: any) => typeof r?.form === "string" && typeof r?.gloss === "string").slice(0, 4), certainty: ["certa", "probabile", "discussa"].includes(x.certainty) ? x.certainty : "discussa", italian: (Array.isArray(x.italian) ? x.italian : []).filter((w: any) => typeof w === "string").slice(0, 6), note: typeof x.note === "string" ? x.note : undefined };
        }
      } catch { setFail("Risposta AI non interpretabile."); }
      save();
    });
    return () => { dead = true; };
  }, [an, page]); // eslint-disable-line
  if (!cand.length) return null;
  return (
    <section className="lex rounded-xl p-4" aria-label="Riscopri il lessico">
      <div className="flex items-center justify-between gap-2"><h2 className="m-0 text-lg">Riscopri il lessico</h2>{busy && <span className="lex-load">Cerco le origini…</span>}</div>
      <p className="mb-3 text-sm" style={{ color: "var(--muted)" }}>Alcune parole di questo testo e da dove vengono. Mentre analizzi la versione, impari anche l'italiano che ne è nato.</p>
      <div className="grid gap-3 sm:grid-cols-2">{shown.map((it) => { const r = s.ety?.[key(it.lemma)];
        return <article key={it.lemma} className="lex-card">
          <div className="flex flex-wrap items-baseline gap-2"><b className="lex-lemma">{it.lemma}</b>{it.tr && <small>{it.tr}</small>}{r && <span className="lex-badge" data-c={r.certainty}>{r.certainty}</span>}</div>
          {r ? <>
            <p>{r.origin}</p>
            {r.roots.length > 0 && <p className="lex-roots">{r.roots.map((x) => <span key={x.form}>{x.form} <i>{x.gloss}</i></span>)}</p>}
            {r.italian.length > 0 && <p><small>In italiano:</small> <b>{r.italian.join(", ")}</b></p>}
            {r.note && <p className="text-xs" style={{ color: "var(--muted)" }}>{r.note}</p>}
            <div className="flex flex-wrap gap-2"><button onClick={() => { addWord(setS, s.lang, it.lemma, it.tr); toast("Aggiunta al vocabolario", "ok"); }}>＋ Vocabolario</button>
              <button onClick={() => { openBot(setS, "lett", `Approfondisci l'etimologia e la storia della parola «${it.lemma}»: famiglia lessicale, evoluzione del significato, esempi in autori classici (indica cosa è certo e cosa discusso).`); go?.("Discover"); }}>📚 Approfondisci</button></div>
            <small className="lex-src">{r.verified ? "✔ Dato verificato (scritto a mano)" : "Generata dall'AI: non verificata"}</small></>
            : busy ? <div className="lex-skel" /> : <p className="text-sm" style={{ color: "var(--muted)" }}>Non disponibile{fail ? `: ${fail}` : "."}</p>}
        </article>; })}</div>
      {cand.length > (page + 1) * 5 && <button className="mt-3" onClick={() => setPage(page + 1)}>Altre parole del testo</button>}
    </section>);
}
