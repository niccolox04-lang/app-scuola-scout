// Strumenti interattivi dentro le chat: quiz/verifiche/missioni, flashcard, albero sintattico, scansione metrica, figure retoriche.
import { useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import { addWord, type Lang, type State } from "./store";
import { scan } from "./meter/scan";
import { toast } from "./ui/fx";

const F = "```";
export const BLOCKS = " STRUMENTI INTERATTIVI: se l'utente chiede quiz, interrogazione, verifica, missione, flashcard, albero sintattico, scansione metrica o figure retoriche, scrivi una breve introduzione e poi UN SOLO blocco recintato con JSON valido (niente commenti), nel formato esatto. "
  + `${F}quiz\n{"title":"","story":"(facoltativa: breve ambientazione)","cat":"morfologia|sintassi|lessico|grammatica","questions":[{"type":"mcq","q":"","options":["",""],"answer":0,"explain":""},{"type":"type","q":"","answer":["forma accettata"],"explain":""}]}\n${F} `
  + `${F}cards\n{"cards":[{"front":"lemma","back":"significato"}]}\n${F} ${F}tree\n{"label":"Periodo","text":"parole","type":"tipo","explain":"regola","children":[]}\n${F} `
  + `${F}scan\n(uno o più versi latini, uno per riga, solo testo)\n${F} ${F}rhet\n{"figures":[{"name":"","quote":"citazione ESATTA dal testo","explain":"","function":""}]}\n${F} `
  + "Nei quiz inserisci solo risposte di cui sei certo e, nelle domande 'type', tutte le forme accettabili; 5 domande salvo richiesta diversa; per una verifica 8 con title. Non usare blocchi per risposte normali.";

const nm = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/ς/g, "σ").replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
type Part = { k: "text" | "quiz" | "cards" | "tree" | "scan" | "rhet"; v: string };
export function parseBlocks(t: string): Part[] {
  const out: Part[] = [], re = /```(quiz|cards|tree|scan|rhet)[^\n]*\n([\s\S]*?)```/g; let last = 0, m: RegExpExecArray | null;
  while ((m = re.exec(t))) { if (m.index > last) out.push({ k: "text", v: t.slice(last, m.index) }); out.push({ k: m[1] as Part["k"], v: m[2].trim() }); last = m.index + m[0].length; }
  if (last < t.length) out.push({ k: "text", v: t.slice(last) });
  return out;
}
export function Rich({ t }: { t: string }) {
  return <>{t.split("\n").map((ln, i) => <p key={i} style={{ margin: ln ? "0 0 .45em" : "0 0 .15em" }}>{ln.split(/(\*\*[^*]+\*\*)/g).map((x, j) => (x.startsWith("**") && x.endsWith("**") ? <b key={j}>{x.slice(2, -2)}</b> : x))}</p>)}</>;
}
type SetS = Dispatch<SetStateAction<State>>;
const bad = <p className="bubble-src">⚠ Lo strumento non è stato generato correttamente: chiedi di nuovo.</p>;

type Q = { type: "mcq" | "type"; q: string; options?: string[]; answer: number | string | string[]; explain?: string };
const valid = (q: any): q is Q => typeof q?.q === "string" && ((q.type === "mcq" && Array.isArray(q.options) && q.options.length >= 2 && Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length) || (q.type === "type" && (typeof q.answer === "string" || (Array.isArray(q.answer) && q.answer.length > 0))));

function QuizCard({ d, setS }: { d: any; setS: SetS }) {
  const qs: Q[] = (Array.isArray(d?.questions) ? d.questions : []).filter(valid);
  const [i, setI] = useState(0), [sel, setSel] = useState<number | null>(null), [txt, setTxt] = useState(""), [res, setRes] = useState<boolean | null>(null), [ok, setOk] = useState(0), [run, setRun] = useState(0);
  if (!qs.length) return bad;
  const done = i >= qs.length, q = qs[i];
  const check = () => {
    const right = q.type === "mcq" ? sel === q.answer : (Array.isArray(q.answer) ? q.answer : [q.answer as string]).some((a) => nm(String(a)) === nm(txt));
    if (q.type === "mcq" ? sel === null : !txt.trim()) return;
    setRes(right); if (right) setOk((x) => x + 1);
    else setS((p) => ({ ...p, errors: [...p.errors, { id: `qz:${Date.now()}:${i}`, cat: typeof d.cat === "string" ? d.cat : "grammatica", note: `${q.q} — ${q.explain ?? ""}`, at: Date.now() }].slice(-300) }));
  };
  const next = () => { setI(i + 1); setSel(null); setTxt(""); setRes(null); };
  if (done) { const g = Math.round((ok / qs.length) * 100) / 10; return <div className="wg"><b>{d.title || "Quiz"}: {ok}/{qs.length}</b><p>Voto indicativo {g}/10 (stima automatica). Gli errori sono nel Quaderno degli errori.</p><button onClick={() => { setI(0); setOk(0); setRun(run + 1); }}>Rifai</button></div>; }
  return <div className="wg" key={`${run}-${i}`}>{i === 0 && (d.title || d.story) && <p className="wg-story">{d.title && <b>{d.title}. </b>}{d.story}</p>}
    <div className="wg-meta">Domanda {i + 1}/{qs.length}</div><p className="wg-q">{q.q}</p>
    {q.type === "mcq" ? <div className="wg-opts">{q.options!.map((o, k) => <button key={k} disabled={res !== null} className={sel === k ? "sel" : ""} onClick={() => setSel(k)}>{o}</button>)}</div>
      : <input value={txt} disabled={res !== null} onChange={(e) => setTxt(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (res === null ? check() : next())} placeholder="La tua risposta" />}
    {res !== null && <p className={res ? "wg-ok" : "wg-ko"} role="status">{res ? "Corretto. " : "Non corretto. "}{q.explain}{!res && q.type === "type" && <> Risposta attesa: <b>{Array.isArray(q.answer) ? q.answer[0] : String(q.answer)}</b>.</>}<small> Il controllo ignora accenti e macron.</small></p>}
    {res === null ? <button className="wg-go" onClick={check}>Verifica</button> : <button className="wg-go" onClick={next}>{i + 1 >= qs.length ? "Risultato" : "Avanti"}</button>}</div>;
}

function CardsCard({ d, setS, lang }: { d: any; setS: SetS; lang: Lang }) {
  const cs: { front: string; back: string }[] = (Array.isArray(d?.cards) ? d.cards : []).filter((c: any) => typeof c?.front === "string" && typeof c?.back === "string");
  if (!cs.length) return bad;
  return <div className="wg"><ul className="wg-list">{cs.map((c, i) => <li key={i}><b>{c.front}</b> — {c.back}</li>)}</ul>
    <button className="wg-go" onClick={() => { cs.forEach((c) => addWord(setS, lang, c.front, c.back)); toast(`${cs.length} parole nel vocabolario`, "ok"); }}>＋ Aggiungi tutte al vocabolario ({cs.length})</button></div>;
}

type TN = { label?: string; text?: string; type?: string; explain?: string; children?: TN[] };
function Node({ n, depth }: { n: TN; depth: number }) {
  if (!n || typeof n !== "object" || depth > 8) return null;
  return <details open={depth < 2} className="wg-node"><summary><b>{n.label ?? "—"}</b>{n.text ? <> · {n.text}</> : null}{n.type ? <i> ({n.type})</i> : null}</summary>{n.explain && <p>{n.explain}</p>}{Array.isArray(n.children) && n.children.slice(0, 20).map((c, i) => <Node key={i} n={c} depth={depth + 1} />)}</details>;
}

function ScanCard({ v, lang }: { v: string; lang: Lang }) {
  if (lang !== "lat") return <p className="bubble-src">La scansione automatica supporta solo l'esametro latino.</p>;
  return <div className="wg">{v.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 6).map((line, k) => {
    const r = scan(line), c = r.cands[0], live = r.syl.filter((s) => !s.elided);
    if (r.error || !c) return <p key={k} className="wg-ko">{r.error ?? "Nessuna scansione compatibile con le lunghezze certe: il verso potrebbe non essere un esametro regolare."}</p>;
    return <div key={k} className="wg-scan"><div className="wg-syls">{live.map((s, i) => <span key={i} className="syl"><i>{s.text}</i><b>{c.pattern[i] === "L" ? "—" : c.pattern[i] === "S" ? "∪" : "×"}</b></span>)}</div>
      <small>{r.cands.length === 1 ? "Scansione univoca date le lunghezze certe." : `Scansione NON univoca: ${r.cands.length} candidate (qui la prima). Aggiungi macron/brevi per restringere.`} Cesura: {c.caesura}.</small></div>;
  })}<small>Calcolata dal motore metrico a regole, non dall'AI.</small></div>;
}

function RhetCard({ d, source }: { d: any; source: string }) {
  const all: any[] = Array.isArray(d?.figures) ? d.figures : [], src = nm(source), ok = all.filter((f) => typeof f?.quote === "string" && f.quote.trim() && src.includes(nm(f.quote)));
  if (!all.length) return <p className="bubble-src">Nessuna figura retorica rilevata.</p>;
  return <div className="wg">{ok.map((f, i) => <div key={i} className="wg-fig"><b>{f.name}</b> — «{f.quote}»<p>{f.explain}</p>{f.function && <small>Funzione: {f.function}</small>}</div>)}
    {!ok.length && <p className="wg-ko">Nessuna proposta è verificabile nel testo.</p>}{all.length > ok.length && <small>{all.length - ok.length} proposta/e scartata/e: la citazione non compare nel testo.</small>}</div>;
}

export function Blocks({ t, setS, lang, source }: { t: string; setS: SetS; lang: Lang; source: string }) {
  return <>{parseBlocks(t).map((p, i) => {
    if (p.k === "text") return p.v.trim() ? <Rich key={i} t={p.v.trim()} /> : null;
    if (p.k === "scan") return <ScanCard key={i} v={p.v} lang={lang} />;
    let d: any; try { d = JSON.parse(p.v); } catch { return <div key={i}>{bad}</div>; }
    if (p.k === "quiz") return <QuizCard key={i} d={d} setS={setS} />;
    if (p.k === "cards") return <CardsCard key={i} d={d} setS={setS} lang={lang} />;
    if (p.k === "tree") return <div key={i} className="wg"><Node n={d} depth={0} /><small>Analisi generata dall'AI: verificala.</small></div>;
    return <RhetCard key={i} d={d} source={source} />;
  })}</>;
}
