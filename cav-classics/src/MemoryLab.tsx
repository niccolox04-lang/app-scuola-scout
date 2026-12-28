// Memoria: prepara un'interrogazione di traduzione. Alleghi il testo (e la tua traduzione), l'app lo divide in frasi,
// pianifica il ripasso fino alla data dell'interrogazione e Gramma ti interroga o ti aiuta a ricordare.
import { useMemo, useState } from "react";
import type { ChangeEvent, Dispatch, SetStateAction } from "react";
import { askAI } from "./ai";
import { ingestFile } from "./ingest";
import { Bar } from "./ui/Bits";
import { toast } from "./ui/fx";
import type { MemSent, MemSet, State } from "./store";

type Props = { s: State; setS: Dispatch<SetStateAction<State>>; go?: (t: string) => void };
const nm = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
const split = (t: string) => t.replace(/\s+/g, " ").split(/(?<=[.;:?!·\u037e])\s+/).map((x) => x.trim()).filter(Boolean);
const daysLeft = (d?: string) => (d ? Math.max(0, Math.ceil((Date.parse(d + "T23:59:00") - Date.now()) / 864e5)) : null);
const learned = (x: MemSent) => (x.interval ?? 0) >= 4;
// Ripasso dilazionato; con una data d'interrogazione gli intervalli non superano mai i giorni che mancano.
const sched = (v: MemSent, g: 0 | 1 | 2 | 3, left: number | null): MemSent => {
  const ease = v.ease ?? 2.5, reps = v.reps ?? 0, iv = v.interval ?? 0, lapses = v.lapses ?? 0;
  if (g === 0) return { ...v, ease: Math.max(1.3, ease - 0.2), reps: 0, interval: 0, lapses: lapses + 1, due: Date.now() + 10 * 60e3 };
  const e2 = Math.max(1.3, ease + (g === 1 ? -0.15 : g === 3 ? 0.15 : 0));
  let n = reps === 0 ? (g === 3 ? 3 : 1) : reps === 1 ? (g === 3 ? 6 : 3) : Math.round(iv * e2 * (g === 1 ? 0.8 : g === 3 ? 1.3 : 1)) || 1;
  if (left !== null) n = Math.max(1, Math.min(n, left - 1));
  return { ...v, ease: e2, reps: reps + 1, interval: n, due: Date.now() + n * 864e5 };
};

async function prepare(lang: "grc" | "lat", orig: string, tr: string): Promise<{ title: string; sents: MemSent[] } | { error: string }> {
  const r = await askAI([{ role: "system", content: "Sei un docente di lingue classiche. Rispondi SOLO con JSON valido, senza testo extra." },
    { role: "user", content: `Testo ${lang === "grc" ? "greco" : "latino"}:\n${orig.slice(0, 3000)}\n\n${tr.trim() ? `Traduzione italiana dello studente (NON modificarla: allineala frase per frase):\n${tr.slice(0, 3000)}` : "Nessuna traduzione fornita: traduci tu in modo fedele e scolastico."}\n\nDividi in frasi (massimo 24). JSON: {"title":"titolo breve","sentences":[{"o":"frase originale identica al testo","t":"traduzione italiana","k":["2-4 parole o costrutti chiave da ricordare"]}]}` }], "deep", 2000);
  if (r.ok) try {
    const d = JSON.parse(r.text.slice(r.text.indexOf("{"), r.text.lastIndexOf("}") + 1));
    const sents: MemSent[] = (Array.isArray(d.sentences) ? d.sentences : []).filter((x: any) => typeof x?.o === "string" && typeof x?.t === "string" && x.o.trim() && x.t.trim()).slice(0, 24).map((x: any) => ({ o: x.o.trim(), t: x.t.trim(), k: (Array.isArray(x.k) ? x.k : []).filter((w: any) => typeof w === "string").slice(0, 4) }));
    if (sents.length) return { title: typeof d.title === "string" && d.title.trim() ? d.title.trim().slice(0, 60) : "Versione", sents };
  } catch { /* si prova la divisione locale */ }
  const a = split(orig), b = split(tr);
  if (tr.trim() && a.length === b.length && a.length) return { title: "Versione", sents: a.map((o, i) => ({ o, t: b[i] })) };
  return { error: r.ok ? "Non sono riuscito a dividere il testo: riprova o dividi tu le frasi, una per riga." : r.error };
}

function Study({ set, onGrade, onExit }: { set: MemSet; onGrade: (i: number, g: 0 | 1 | 2 | 3) => void; onExit: () => void }) {
  const left = daysLeft(set.due), per = Math.max(1, Math.ceil(set.sents.filter((x) => !learned(x)).length / Math.max(1, left ?? 7)));
  const queue = useMemo(() => { const n = Date.now(), seen = set.sents.map((x, i) => ({ x, i })).filter(({ x }) => x.due !== undefined && x.due <= n), fresh = set.sents.map((x, i) => ({ x, i })).filter(({ x }) => x.due === undefined).slice(0, per); return [...seen, ...fresh]; }, []); // eslint-disable-line
  const [qi, setQi] = useState(0), [ans, setAns] = useState(""), [hint, setHint] = useState(0), [chk, setChk] = useState<null | { score: number; miss: Set<string> }>(null);
  if (!queue.length) return <div className="space-y-2"><p>Niente da ripassare adesso: torna più tardi, o usa «Interrogami» con Gramma.</p><button onClick={onExit}>Indietro</button></div>;
  if (qi >= queue.length) return <div className="space-y-2"><h3 className="m-0">Sessione finita</h3><p>Hai ripassato {queue.length} frasi. Il prossimo ripasso è già programmato{left !== null ? ` prima dell'interrogazione (tra ${left} giorni)` : ""}.</p><button className="btn" onClick={onExit}>Torna alla versione</button></div>;
  const { x, i } = queue[qi], words = x.t.split(/\s+/), hintText = hint === 1 ? (x.k ?? []).join(" · ") || "Nessuna parola chiave" : hint === 2 ? words.slice(0, Math.ceil(words.length / 3)).join(" ") + " …" : hint >= 3 ? words.slice(0, Math.ceil((words.length * 2) / 3)).join(" ") + " …" : "";
  const check = () => { const ref = nm(x.t).split(" ").filter(Boolean), got = new Set(nm(ans).split(" ")), miss = new Set(ref.filter((w) => !got.has(w))); setChk({ score: ref.length ? 1 - miss.size / ref.length : 0, miss }); };
  const sug = chk ? (chk.score >= 0.9 ? 3 : chk.score >= 0.7 ? 2 : chk.score >= 0.4 ? 1 : 0) : -1;
  const next = (g: 0 | 1 | 2 | 3) => { onGrade(i, g); setQi(qi + 1); setAns(""); setHint(0); setChk(null); };
  return <div className="space-y-3" key={qi}>
    <div className="flex items-center justify-between text-xs" style={{ color: "var(--muted)" }}><span>Frase {qi + 1} di {queue.length}</span><button onClick={onExit} style={{ padding: ".1rem .6rem" }}>Esci</button></div>
    <p className="classic m-0">{x.o}</p>
    {hintText && <p className="mem-hint" role="note">💡 {hintText}</p>}
    <textarea value={ans} disabled={!!chk} onChange={(e) => setAns(e.target.value)} rows={3} placeholder="Scrivi la traduzione a memoria…" className="w-full p-2" />
    {!chk ? <div className="flex flex-wrap gap-2"><button className="btn" disabled={!ans.trim()} onClick={check}>Verifica</button><button onClick={() => setHint(Math.min(3, hint + 1))}>Suggerimento {hint ? `(${hint}/3)` : ""}</button><button onClick={() => { setAns(""); check(); }}>Non ricordo</button></div>
      : <div className="space-y-2"><p className="m-0 text-sm" style={{ color: "var(--muted)" }}>Ricordato circa il {Math.round(chk.score * 100)}% (confronto sulle parole: traduzioni diverse ma corrette possono contare come errori).</p>
        <p className="mem-ref m-0">{x.t.split(/(\s+)/).map((w, k) => (chk.miss.has(nm(w)) && nm(w) ? <mark key={k}>{w}</mark> : <span key={k}>{w}</span>))}</p>
        <div className="flex flex-wrap gap-2">{([[0, "Non so"], [1, "Difficile"], [2, "Bene"], [3, "Facile"]] as const).map(([g, l]) => <button key={g} onClick={() => next(g)} style={sug === g ? { borderColor: "var(--accent)", boxShadow: "0 0 0 3px color-mix(in oklab,var(--accent) 22%,transparent)" } : {}}>{l}{sug === g ? " ·" : ""}</button>)}</div></div>}
  </div>;
}

export default function MemoryLab({ s, setS, go }: Props) {
  const sets = s.mem ?? [], [sel, setSel] = useState<string | null>(null), [mode, setMode] = useState<"view" | "new" | "study">("view");
  const [title, setTitle] = useState(""), [orig, setOrig] = useState(""), [tr, setTr] = useState(""), [due, setDue] = useState(""), [busy, setBusy] = useState(false), [msg, setMsg] = useState(""), [show, setShow] = useState(true);
  const upd = (id: string, f: (x: MemSet) => MemSet) => setS((p) => ({ ...p, mem: (p.mem ?? []).map((x) => (x.id === id ? f(x) : x)) }));
  const cur = sets.find((x) => x.id === sel) ?? null;
  const attach = (which: "o" | "t") => async (e: ChangeEvent<HTMLInputElement>) => { const f = e.target.files?.[0]; if (!f) return; setMsg(`Lettura di ${f.name}…`); try { const r = await ingestFile(f, s.lang, setMsg); (which === "o" ? setOrig : setTr)(r.text); setMsg(r.note); } catch (er) { setMsg(er instanceof Error ? er.message : "Lettura non riuscita."); } };
  const create = async () => {
    setBusy(true); setMsg("Preparo le frasi con l'aiuto di Gramma…"); const r = await prepare(s.lang, orig, tr); setBusy(false);
    if ("error" in r) { setMsg(r.error); return; }
    const m: MemSet = { id: `m${Date.now()}`, title: title.trim() || r.title, lang: s.lang, created: Date.now(), due: due || undefined, sents: r.sents };
    setS((p) => ({ ...p, mem: [m, ...(p.mem ?? [])].slice(0, 30) })); setSel(m.id); setMode("view"); setMsg(""); setOrig(""); setTr(""); setTitle(""); setDue(""); toast("Versione pronta da studiare", "ok");
  };
  const ask = (bot: "gramm" | "lett", text: string) => { if (!cur) return; setS((p) => ({ ...p, ctx: { lang: cur.lang, title: cur.title, text: cur.sents.map((x) => x.o).join(" ").slice(0, 1500) }, botDraft: { bot, text: text.slice(0, 1900) } })); go?.(bot === "gramm" ? "Grammar Lab" : "Discover"); };

  if (mode === "new") return <section className="rounded-xl space-y-3 p-4 text-sm"><h2 className="m-0 text-lg">Nuova versione da imparare</h2>
    <p style={{ color: "var(--muted)" }}>Incolla o allega il testo che devi saper tradurre. Se hai già la traduzione (la tua o quella della classe) aggiungila: la userò senza modificarla.</p>
    <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Titolo (es. Cesare, BG I 1–3)" className="w-full p-2" />
    <label className="grid gap-1">Testo originale<textarea value={orig} onChange={(e) => setOrig(e.target.value)} rows={5} className="w-full p-2" /><input type="file" accept="*/*" onChange={attach("o")} /></label>
    <label className="grid gap-1">Traduzione italiana (facoltativa)<textarea value={tr} onChange={(e) => setTr(e.target.value)} rows={4} className="w-full p-2" /><input type="file" accept="*/*" onChange={attach("t")} /></label>
    <label className="grid gap-1">Data dell'interrogazione (facoltativa)<input type="date" value={due} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setDue(e.target.value)} className="p-2" /></label>
    {msg && <p role="status">{msg}</p>}
    <div className="flex gap-2"><button className="btn" disabled={busy || orig.trim().length < 10} onClick={create}>{busy ? "…" : "Prepara le frasi"}</button><button onClick={() => { setMode("view"); setMsg(""); }}>Annulla</button></div></section>;

  if (cur && mode === "study") return <section className="rounded-xl p-4"><Study set={cur} onExit={() => setMode("view")} onGrade={(i, g) => upd(cur.id, (m) => ({ ...m, sents: m.sents.map((x, k) => (k === i ? sched(x, g, daysLeft(m.due)) : x)) }))} /></section>;

  if (cur) { const L = daysLeft(cur.due), done = cur.sents.filter(learned).length, due = cur.sents.filter((x) => x.due !== undefined && x.due <= Date.now()).length, fresh = cur.sents.filter((x) => x.due === undefined).length, per = Math.ceil((cur.sents.length - done) / Math.max(1, L ?? 7));
    return <div className="space-y-3">
      <section className="rounded-xl space-y-3 p-4 text-sm">
        <div className="flex items-start justify-between gap-2"><div><button onClick={() => setSel(null)} style={{ padding: ".1rem .6rem" }}>← Le mie versioni</button><h2 className="mb-0 mt-2 text-lg">{cur.title}</h2></div><button onClick={() => { if (confirm("Eliminare questa versione?")) { setS((p) => ({ ...p, mem: (p.mem ?? []).filter((x) => x.id !== cur.id) })); setSel(null); } }} style={{ padding: ".1rem .6rem" }}>Elimina</button></div>
        <Bar value={(done / cur.sents.length) * 100} /><p className="m-0">{done}/{cur.sents.length} frasi memorizzate · {due} da ripassare · {fresh} nuove</p>
        <label className="flex flex-wrap items-center gap-2">Interrogazione: <input type="date" value={cur.due ?? ""} onChange={(e) => upd(cur.id, (m) => ({ ...m, due: e.target.value || undefined }))} className="p-1.5" />{L !== null && <b>{L === 0 ? "oggi" : `tra ${L} giorni`}</b>}</label>
        {L !== null && <p className="m-0 rounded-lg p-2" style={{ background: "color-mix(in oklab,var(--accent) 10%,transparent)" }}>📅 Piano: circa <b>{per}</b> {per === 1 ? "frase nuova" : "frasi nuove"} al giorno, più i ripassi. Gli intervalli di ripasso non superano mai la data dell'interrogazione.</p>}
        <div className="flex flex-wrap gap-2"><button className="btn" onClick={() => setMode("study")}>▶ Studia ora</button>
          <button onClick={() => ask("gramm", `Fai l'interrogazione di traduzione sul documento attivo come un professore: una frase alla volta, in ordine casuale; chiedimi la traduzione, valutala (morfologia, sintassi, lessico, omissioni), correggimi, poi passa alla successiva. Dopo 6 frasi dammi un voto indicativo e cosa ripassare. Mia traduzione di riferimento (non rivelarla prima della mia risposta): ${cur.sents.map((x, i) => `${i + 1}. ${x.t}`).join(" | ")}`)}>🎤 Interrogami (Gramma)</button>
          <button onClick={() => ask("gramm", `Aiutami a memorizzare la traduzione di queste frasi: per le più difficili dammi trucchi mnemonici, parole chiave, schemi di costruzione e associazioni con l'italiano (se un'associazione etimologica è solo mnemonica e non storica, dillo). Frasi: ${[...cur.sents].sort((a, b) => (b.lapses ?? 0) - (a.lapses ?? 0)).slice(0, 5).map((x) => `${x.o} = ${x.t}`).join(" | ")}`)}>💡 Trucchi per ricordare</button>
          <button onClick={() => ask("gramm", "Spiega frase per frase le costruzioni sintattiche del documento attivo, in modo che capisca perché la traduzione è così e riesca a ricordarla.")}>🧩 Spiega le costruzioni</button>
          <button onClick={() => ask("lett", `Dammi il contesto letterario di questo brano e l'etimologia delle parole importanti (${cur.sents.flatMap((x) => x.k ?? []).slice(0, 8).join(", ")}), distinguendo certo e discusso.`)}>📚 Contesto e parole (Lectio)</button></div>
      </section>
      <section className="rounded-xl space-y-2 p-4 text-sm"><div className="flex justify-between"><h3 className="m-0">Frasi</h3><label className="flex items-center gap-2"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />mostra traduzione</label></div>
        {cur.sents.map((x, i) => <div key={i} className="mem-row"><p className="classic m-0">{x.o}</p>{show && <p className="m-0" style={{ color: "var(--muted)" }}>{x.t}</p>}{learned(x) && <span className="mem-ok" title="Memorizzata">✓</span>}</div>)}</section>
    </div>; }

  return <section className="rounded-xl space-y-3 p-4 text-sm"><h2 className="m-0 text-lg">Prepara un'interrogazione</h2>
    <p style={{ color: "var(--muted)" }}>Allega la versione da imparare: la divido in frasi, pianifico il ripasso fino al giorno dell'interrogazione e Gramma ti interroga o ti aiuta a ricordare.</p>
    <button className="btn" onClick={() => setMode("new")}>＋ Nuova versione da imparare</button>
    {sets.length === 0 ? <p style={{ color: "var(--muted)" }}>Non hai ancora versioni salvate.</p> : <div className="grid gap-2">{sets.map((m) => { const d = m.sents.filter(learned).length, L = daysLeft(m.due);
      return <button key={m.id} onClick={() => { setSel(m.id); setMode("view"); }} className="text-left" style={{ padding: ".8rem 1rem" }}><b>{m.title}</b> <span style={{ color: "var(--muted)" }}>· {m.lang === "grc" ? "greco" : "latino"} · {d}/{m.sents.length} memorizzate{L !== null ? ` · interrogazione ${L === 0 ? "oggi" : `tra ${L} gg`}` : ""}</span></button>; })}</div>}</section>;
}
