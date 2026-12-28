import { useEffect, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import type { Analysis, Saved, State } from "./store";
import { ingestFile } from "./ingest";
import LexiconPanel from "./LexiconPanel";
import AiBar from "./ui/AiBar";
import { copyText } from "./ui/copy";
import { analyze, evaluate, type Evaluation } from "./translate";

type Props = { s: State; setS: Dispatch<SetStateAction<State>>; go?: (t: string) => void };
const box = "rounded-xl border border-zinc-300 p-4 dark:border-zinc-700";
const btn = "rounded-lg px-4 py-2 text-white disabled:opacity-50";
const MODES = [["guided", "Guidata"], ["assisted", "Assistita"], ["complete", "Completa"], ["exam", "Esame"]] as const;
type Mode = (typeof MODES)[number][0];

export default function TranslationStudio({ s, setS, go }: Props) {
  const [text, setText] = useState(""), [msg, setMsg] = useState(""), [busy, setBusy] = useState(false), [conf, setConf] = useState<number | null>(null);
  const [an, setAn] = useState<Analysis | null>(null), [src, setSrc] = useState(""), [mode, setMode] = useState<Mode>("guided"), [wi, setWi] = useState(-1), [gi, setGi] = useState(0), [hint, setHint] = useState(false), [rev, setRev] = useState(false);
  const [tr, setTr] = useState(""), [ev, setEv] = useState<Evaluation | null>(null), [cur, setCur] = useState<string | null>(null);
  const accent = { background: "var(--accent)" };
  useEffect(() => { if (s.draft) { setText(s.draft.text); setAn(null); setS((p) => ({ ...p, draft: null })); } }, [s.draft, setS]);

  const upload = async (f: File) => {
    setBusy(true); setMsg(`Lettura di ${f.name}…`); setConf(null);
    try { const r = await ingestFile(f, s.lang, setMsg); setText(r.text); setMsg(r.note); } catch (e) { setMsg(e instanceof Error ? e.message : "Lettura non riuscita."); }
    setBusy(false);
  };
  const run = async () => {
    setBusy(true); setMsg("Analisi in corso…"); setAn(null); setEv(null); setWi(-1); setGi(0); setHint(false); setRev(false);
    const r = await analyze(s.lang, text.slice(0, 1200));
    setBusy(false);
    if ("error" in r) setMsg(r.error); else { setAn(r.analysis); setSrc(r.src); setMsg(""); setS((p) => ({ ...p, ctx: { lang: s.lang, title: text.trim().slice(0, 36) || "Testo", text: text.slice(0, 1500) } })); }
  };
  const correct = async () => {
    if (!tr.trim()) return; setBusy(true); setMsg("Correzione in corso…");
    const r = await evaluate(s.lang, text.slice(0, 1200), tr); setBusy(false);
    if ("error" in r) { setMsg(r.error); return; }
    setMsg(""); setEv(r.ev);
    setS((p) => ({ ...p, errors: [...p.errors, ...r.ev.errors.map((e, k) => ({ id: `tr:${Date.now()}:${k}`, cat: "traduzione", note: `${e.type}: ${e.where} — ${e.explain}`, at: Date.now() }))].slice(-300) }));
  };
  const save = () => {
    const id = cur ?? `t${Date.now()}`, item: Saved = { id, lang: s.lang, text, analysis: an ?? undefined, userTr: tr || undefined, score: ev?.score, at: Date.now() };
    setS((p) => ({ ...p, library: [item, ...p.library.filter((x) => x.id !== id)] })); setCur(id); setMsg("Salvata nella biblioteca.");
  };
  const exportIt = () => {
    const body = `${text}\n\n--- Analisi (generata dall'AI, non verificata) ---\n${an?.translation ?? ""}\n\n--- La tua traduzione ---\n${tr}\n\n${ev ? `Voto indicativo: ${ev.score}/10\n${ev.verdict}` : ""}`;
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([body], { type: "text/plain" })); a.download = "versione.txt"; a.click();
  };
  const addVocab = (lemma: string, t: string) => setS((p) => p.vocab.some((v) => v.lemma === lemma && v.lang === s.lang) ? p : { ...p, vocab: [...p.vocab, { lang: s.lang, lemma, tr: t, at: Date.now() }] });
  const w = an && wi >= 0 ? an.words[wi] : null;

  return (
    <div className="space-y-4">
      <section className={box}>
        <h2 className="font-semibold">Nuova versione ({s.lang === "grc" ? "greco" : "latino"})</h2>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} placeholder="Incolla o scrivi il testo (max 1200 caratteri analizzati)…" className="mt-2 w-full rounded-lg border bg-transparent px-3 py-2" />
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <input type="file" accept="*/*" disabled={busy} onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
          <button onClick={run} disabled={busy || !text.trim()} className={btn} style={accent}>Analizza</button>
        </div>
        {conf !== null && <p className="mt-2 rounded-lg bg-amber-100 p-2 text-sm text-amber-900">Testo riconosciuto con confidenza {Math.round(conf)}%. L'OCR può sbagliare, soprattutto sul greco politonico: controlla e correggi il testo qui sopra prima di analizzare.</p>}
        {msg && <p className="mt-2 text-sm">{msg}</p>}
      </section>
      {busy && <AiBar label="Analisi in corso…" />}

      {an && <section className={box + " space-y-3"}>
        <div className="flex flex-wrap gap-1">{an.words.map((x, i) => <button key={i} onClick={() => setWi(i)} className="rounded border px-2 py-0.5" style={wi === i ? { ...accent, color: "#fff" } : {}}>{x.form}</button>)}</div>
        <div className="flex flex-wrap gap-2 no-print"><button onClick={() => copyText(an.translation + "\n\n" + an.words.map((w) => `${w.form} — ${w.lemma ?? ""} — ${w.translation ?? ""} — ${[w.pos, w.morph, w.function].filter(Boolean).join(" · ")}`).join("\n"))}>Copia analisi e traduzione</button><button onClick={() => copyText(an.translation)}>Copia solo traduzione</button><button onClick={() => window.print()}>🖨 Stampa</button></div>
          <p className="text-xs opacity-60">Analisi generata dall'AI ({src}), non verificata su lessici o corpora: confrontala col vocabolario.</p>
        {w && <div className="rounded-lg bg-zinc-100 p-3 text-sm dark:bg-zinc-800">
          <b>{w.form}</b>{([["Lemma", w.lemma], ["Traduzione", w.translation], ["Categoria", w.pos], ["Morfologia", w.morph], ["Funzione", w.function]] as const).filter(([, v]) => v).map(([k, v]) => <p key={k}>{k}: {v}</p>)}
          {w.alternatives?.length ? <p>Alternative: {w.alternatives.join("; ")}</p> : null}
          <div className="mt-2 flex flex-wrap gap-2">{w.lemma && <button onClick={() => addVocab(w.lemma!, w.translation ?? "")} className="px-2 py-1">+ Vocabolario</button>}
          <button className="px-2 py-1" onClick={() => { setS((p) => ({ ...p, botDraft: { bot: "gramm", text: `Spiega la forma «${w.form}»${w.lemma ? ` (lemma ${w.lemma})` : ""} in questa frase: «${text.slice(0, 300)}». Analizza morfologia e funzione sintattica ed elenca le alternative possibili.` } })); go?.("Grammar Lab"); }}>💬 Gramma</button>
          <button className="px-2 py-1" onClick={() => { setS((p) => ({ ...p, botDraft: { bot: "lett", text: `Qual è l'etimologia di «${w.lemma ?? w.form}»? Distingui ciò che è certo da ciò che è probabile o discusso e indica parole italiane derivate.` } })); go?.("Discover"); }}>📚 Etimologia</button></div>
        </div>}
        <div className="flex gap-1">{MODES.map(([k, l]) => <button key={k} onClick={() => setMode(k)} className="rounded-lg border px-3 py-1 text-sm" style={mode === k ? { ...accent, color: "#fff" } : {}}>{l}</button>)}</div>

        {mode === "guided" && (an.guide?.length ? <div className="text-sm">
          <p className="font-medium">{an.guide[gi].q}</p>
          {hint && <p className="opacity-80">Suggerimento: {an.guide[gi].hint}</p>}{rev && <p className="font-medium">Risposta: {an.guide[gi].answer}</p>}
          <div className="mt-2 flex gap-2"><button onClick={() => setHint(true)} className="rounded border px-2 py-1">Suggerimento</button><button onClick={() => setRev(true)} className="rounded border px-2 py-1">Mostra risposta</button>
            <button disabled={gi + 1 >= an.guide.length} onClick={() => { setGi(gi + 1); setHint(false); setRev(false); }} className="rounded border px-2 py-1 disabled:opacity-40">Avanti</button></div></div> : <p className="text-sm">Nessuna domanda guida generata: riprova l'analisi.</p>)}
        {mode === "assisted" && <ul className="space-y-1 text-sm">{an.words.map((x, i) => <li key={i}><b>{x.form}</b> {[x.pos, x.morph, x.function].filter(Boolean).join(" · ")}</li>)}</ul>}
        {mode === "complete" && <div className="text-sm"><p className="font-medium">{an.translation}</p>{an.notes && <p className="mt-2 opacity-80">{an.notes}</p>}</div>}
        {mode === "exam" && <p className="text-sm">Traduci da solo qui sotto, poi premi «Correggi». Analisi e traduzione restano nascoste finché non hai consegnato.</p>}

        <div><textarea value={tr} onChange={(e) => setTr(e.target.value)} rows={3} placeholder="La tua traduzione in italiano…" className="w-full rounded-lg border bg-transparent px-3 py-2" />
          <div className="mt-2 flex flex-wrap gap-2"><button onClick={correct} disabled={busy || !tr.trim()} className={btn} style={accent}>Correggi</button><button onClick={save} className="rounded-lg border px-3 py-2">Salva</button><button onClick={exportIt} className="rounded-lg border px-3 py-2">Esporta</button></div></div>
        {ev && <div className="rounded-lg bg-zinc-100 p-3 text-sm dark:bg-zinc-800"><p><b>Voto indicativo: {ev.score}/10</b> — {ev.verdict}</p>
          {ev.errors.map((e, i) => <p key={i}>• {e.type}: «{e.where}» — {e.explain}</p>)}
          {ev.alternatives?.length ? <p>Alternative corrette: {ev.alternatives.join(" / ")}</p> : null}<p className="mt-1">{ev.feedback}</p>
          {mode === "exam" && <p className="mt-2 font-medium">Traduzione di riferimento: {an.translation}</p>}</div>}
      </section>}

      {an && mode !== "exam" && <LexiconPanel s={s} setS={setS} an={an} go={go} />}

      <section className={box}><h2 className="font-semibold">Biblioteca delle versioni</h2>
        {s.library.length === 0 ? <p className="mt-1 text-sm opacity-70">Nessuna versione salvata.</p> : <ul className="mt-2 space-y-2">{s.library.map((v) => <li key={v.id} className="flex items-center justify-between gap-2 text-sm">
          <span className="truncate">{v.lang === "grc" ? "GR" : "LAT"} · {v.text.slice(0, 50)}{v.score !== undefined && ` · ${v.score}/10`}</span>
          <span className="flex gap-1"><button className="rounded border px-2" onClick={() => { setText(v.text); setAn(v.analysis ?? null); setTr(v.userTr ?? ""); setEv(null); setCur(v.id); }}>Apri</button><button className="rounded border px-2" onClick={() => setS((p) => ({ ...p, library: p.library.filter((x) => x.id !== v.id) }))}>Elimina</button></span></li>)}</ul>}
      </section>
    </div>);
}
