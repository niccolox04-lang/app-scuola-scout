import { useEffect, useRef, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import { askAI, TUTOR_SYSTEM } from "./ai";
import { ground } from "./ground";
import { openBot, setCtx, type BotMsg, type State } from "./store";
import { toast } from "./ui/fx";
import AiBar from "./ui/AiBar";
import { ingestFile } from "./ingest";
import { BLOCKS, Blocks } from "./Widgets";

type Kind = "gramm" | "lett";
type Props = { s: State; setS: Dispatch<SetStateAction<State>>; go?: (t: string) => void };
const L = (s: State) => (s.lang === "grc" ? "greco antico" : "latino");
export const BOTS = {
  gramm: { name: "Gramma", sub: "grammatica, morfologia e sintassi", glyph: "Γ", tab: "Grammar Lab", other: "lett" as Kind, otherLabel: "Etimologia e letteratura con Lectio",
    sys: (s: State) => `${TUTOR_SYSTEM} Sei GRAMMA, il tutor di GRAMMATICA di ${L(s)}. Rispondi in italiano con questa struttura quando serve: regola, esempio, eccezioni o trappole frequenti. Distingui sempre morfologia e sintassi. Se una forma è ambigua elenca le analisi possibili e quale è più plausibile. Non inventare paradigmi o forme: se non sei certo, dillo. Risposte di al massimo circa 250 parole; per una domanda teorica chiudi, se utile, con un mini-esercizio da risolvere.`,
    chips: (l: string) => l === "grc" ? ["Come si forma l'aoristo?", "Spiega il genitivo assoluto", "Regole base di spiriti e accenti", "Interrogami sull'articolo"] : ["Spiega l'ablativo assoluto", "Gerundio o gerundivo?", "Come riconosco un genitivo?", "Interrogami sulla 2ª declinazione"] },
  lett: { name: "Lectio", sub: "letteratura, cultura ed etimologia", glyph: "Λ", tab: "Discover", other: "gramm" as Kind, otherLabel: "Grammatica con Gramma",
    sys: (s: State) => `${TUTOR_SYSTEM} Sei LECTIO, la guida alla LETTERATURA, alla STORIA e all'ETIMOLOGIA del mondo classico (${L(s)}). Rispondi in italiano. Per ogni affermazione dubbia indica se è CERTA, PROBABILE o DISCUSSA. Non inventare citazioni, date, attribuzioni o derivazioni: se non sei sicuro dillo. Non riprodurre lunghi brani né traduzioni moderne protette. Collega volentieri autore, opera, stile e lessico; quando utile suggerisci un brano da aprire in Traduzione. Al massimo circa 250 parole.`,
    chips: (l: string) => l === "grc" ? ["Chi era Erodoto?", "Etimologia di «democrazia»", "La questione omerica", "Epica e lirica: differenze"] : ["Chi era Catullo?", "Etimologia di «cultura»", "Lo stile di Tacito", "Cicerone e Cesare a confronto"] },
} as const;

function RichUnused({ t }: { t: string }) {
  return <>{t.split("\n").map((ln, i) => <p key={i} style={{ margin: ln ? "0 0 .45em" : "0 0 .15em" }}>{ln.split(/(\*\*[^*]+\*\*)/g).map((x, j) => (x.startsWith("**") && x.endsWith("**") ? <b key={j}>{x.slice(2, -2)}</b> : x))}</p>)}</>;
}

const TOOLS: Record<Kind, { i: string; l: string; q: (d: string) => string }[]> = {
  gramm: [{ i: "📝", l: "Quiz", q: (d) => `Fammi un quiz di 5 domande ${d}` }, { i: "🎓", l: "Verifica", q: (d) => `Fammi una verifica di 8 domande (title «Verifica») ${d}, con voto finale` }, { i: "🗂️", l: "Flashcard", q: (d) => `Crea 8 flashcard del lessico importante ${d}` }, { i: "🌳", l: "Albero", q: (d) => `Fai l'albero sintattico ${d === "su: " ? "del periodo: " : "della prima frase del documento attivo"}` }],
  lett: [{ i: "🧭", l: "Missione", q: (d) => `Inventa una missione (quiz narrativo con story ambientata nel mondo classico) ${d}` }, { i: "📏", l: "Scansione", q: (d) => `Scandisci ${d === "su: " ? "questo verso latino: " : "il primo verso del documento attivo"}` }, { i: "🎭", l: "Retorica", q: (d) => `Individua le figure retoriche ${d}, solo se davvero presenti` }, { i: "📝", l: "Quiz", q: (d) => `Fammi un quiz di 5 domande ${d}` }],
};

export default function Bot({ kind, s, setS, go }: Props & { kind: Kind }) {
  const B = BOTS[kind], hist = s.chats?.[kind] ?? [], [q, setQ] = useState(""), [busy, setBusy] = useState(false), [att, setAtt] = useState(false), [tt, setTt] = useState(""), [tx, setTx] = useState(""), [reading, setReading] = useState(false), [note, setNote] = useState("");
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, [hist.length, busy]);
  const save = (h: BotMsg[]) => setS((p) => ({ ...p, chats: { ...p.chats, [kind]: h.slice(-30) } }));

  const send = async (t?: string) => {
    const text = (t ?? q).trim().slice(0, 2000); if (!text || busy) return;
    setQ(""); setBusy(true);
    const h: BotMsg[] = [...hist, { role: "user", content: text }]; save(h);
    const g = ground(kind, text, s.lang), p = s.profile, errs = s.errors.slice(-4).map((e) => e.note.slice(0, 120)).join(" | ");
    const sys = B.sys(s) + BLOCKS + (p?.schoolYear ? ` Classe dello studente: ${p.schoolYear}.` : "") + (p?.weak ? ` Argomenti da recuperare: ${p.weak}.` : "") + (errs ? ` Errori recenti: ${errs}.` : "")
      + (s.ctx ? ` DOCUMENTO ATTIVO «${s.ctx.title}» (${s.ctx.lang === "grc" ? "greco" : "latino"}): «${s.ctx.text.slice(0, 1200)}». Se la domanda lo riguarda, rispondi in riferimento a questo testo.` : "") + g.text;
    const r = await askAI([{ role: "system", content: sys }, ...h.slice(-8).map((m) => ({ role: m.role, content: m.content }))], "deep", 1800);
    setBusy(false);
    save([...h, { role: "assistant", content: r.ok ? r.text : r.error, src: r.ok && g.labels.length ? g.labels : undefined }]);
  };
  // domanda arrivata da un'altra sezione (parola da analizzare, errore, brano...)
  useEffect(() => { const d = s.botDraft; if (d && d.bot === kind) { setS((p) => ({ ...p, botDraft: null })); if (d.text) void send(d.text); } }, [s.botDraft]); // eslint-disable-line
  const doc = s.ctx ? "sul documento attivo" : "su: ";
  const useTool = (q: (d: string) => string) => { const t = q(doc); if (t.endsWith(": ")) setQ(t); else void send(t); };
  const source = (s.ctx?.text ?? "") + " " + hist.filter((m) => m.role === "user").map((m) => m.content).join(" ");
  const handoff = () => { const last = [...hist].reverse().find((m) => m.role === "user"); openBot(setS, B.other, last ? `Riprendo questa domanda da un altro punto di vista: ${last.content}` : ""); go?.(BOTS[B.other].tab); };

  return (
    <section className="bot rounded-xl">
      <header className="bot-head"><span className="bot-avatar" aria-hidden="true">{B.glyph}</span><div><h2>{B.name}</h2><p>{B.sub}</p></div>
        {hist.length > 0 && <button className="bot-mini" onClick={() => confirm("Cancellare la conversazione?") && save([])} aria-label="Nuova conversazione">Nuova</button>}</header>
      {s.ctx && <div className="bot-ctx"><span>📎 Documento attivo: <b>{s.ctx.title}</b></span><button className="bot-mini" onClick={() => setCtx(setS, null)} aria-label="Rimuovi documento">×</button></div>}
      <div className="bot-log" aria-live="polite">
        {hist.length === 0 && <div className="bot-empty"><p>Chiedimi quello che vuoi su <b>{L(s)}</b>: rispondo in tempo reale, con dati verificati quando ce li ho.</p>
          <div className="bot-chips">{B.chips(s.lang).map((c) => <button key={c} onClick={() => send(c)}>{c}</button>)}</div></div>}
        {hist.map((m, i) => <div key={i} className={`bubble ${m.role === "user" ? "me" : "ai"}`}><Blocks t={m.content} setS={setS} lang={s.lang} source={source} />
          {m.src && <div className="bubble-src">✔ Fonte verificata: {m.src.join(" · ")}</div>}
          {m.role === "assistant" && i === hist.length - 1 && !busy && <div className="bubble-act">
            <button onClick={() => { void navigator.clipboard?.writeText(m.content); toast("Copiato", "ok"); }}>Copia</button>
            <button onClick={handoff}>↪ {B.otherLabel}</button>
            {s.ctx && <button onClick={() => { setS((p) => ({ ...p, draft: { lang: s.ctx!.lang, text: s.ctx!.text } })); go?.("Translation Studio"); }}>✍️ Traduci il documento</button>}</div>}</div>)}
        {busy && <AiBar label="Il tutor sta rispondendo…" />}
        <div ref={end} />
      </div>
      {att && <div className="bot-att"><input value={tt} onChange={(e) => setTt(e.target.value)} placeholder="Titolo (es. Cesare, BG I 1)" className="px-3 py-2" />
        <textarea value={tx} onChange={(e) => setTx(e.target.value)} rows={3} placeholder="Incolla un testo oppure allega un file (PDF, foto, Word, testo…)" className="px-3 py-2" />
        <div className="flex flex-wrap items-center gap-2"><input type="file" accept="*/*" disabled={reading} onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; setReading(true); setNote(`Lettura di ${f.name}…`); try { const r = await ingestFile(f, s.lang, setNote); setTx(r.text); setTt((x) => x || f.name.replace(/\.[^.]+$/, "")); setNote(r.note); } catch (er) { setNote(er instanceof Error ? er.message : "Lettura non riuscita."); } setReading(false); }} />
          <button disabled={!tx.trim()} onClick={() => { setCtx(setS, { lang: s.lang, title: tt.trim() || tx.trim().slice(0, 30), text: tx.trim() }); setAtt(false); setTx(""); setTt(""); toast("Documento attivo impostato", "ok"); }}>Usa come documento attivo</button>
          {note && <span className="text-xs" role="status">{note}</span>}</div></div>}
      <div className="bot-tools" aria-label="Strumenti">{TOOLS[kind].map((t) => <button key={t.l} disabled={busy} onClick={() => useTool(t.q)}>{t.i} {t.l}</button>)}</div>
      <div className="bot-input"><button className="bot-mini" onClick={() => setAtt(!att)} aria-label="Allega un testo" aria-expanded={att}>📎</button>
        <textarea value={q} rows={1} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }} placeholder={`Scrivi a ${B.name}…`} aria-label={`Messaggio per ${B.name}`} />
        <button onClick={() => send()} disabled={busy || !q.trim()} className="bot-send text-white" style={{ background: "var(--accent)" }}>Invia</button></div>
      <p className="bot-note">Risposte generate dall'AI: verifica sul manuale. Le fonti verificate sono segnalate.</p>
    </section>);
}

// Schede d'accesso in Home
export function BotLauncher({ s, setS, go }: Props & { go: (t: string) => void }) {
  return <div className="grid gap-3 sm:grid-cols-2">{(["gramm", "lett"] as Kind[]).map((k) => { const B = BOTS[k], last = [...(s.chats?.[k] ?? [])].reverse().find((m) => m.role === "user");
    return <button key={k} className="rounded-xl launcher" onClick={() => { openBot(setS, k); go(B.tab); }}><span className="bot-avatar" aria-hidden="true">{B.glyph}</span><span><b>{B.name}</b><small>{last ? `Ultima domanda: ${last.content.slice(0, 48)}…` : B.sub}</small></span></button>; })}
    {s.ctx && <p className="bot-ctx sm:col-span-2"><span>📎 Documento attivo: <b>{s.ctx.title}</b> — entrambi i tutor lo conoscono.</span></p>}</div>;
}
