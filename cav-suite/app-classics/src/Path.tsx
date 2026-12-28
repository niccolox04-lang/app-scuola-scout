import { useEffect, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import { slotsFor } from "./content";
import { genLesson } from "./content/gen";
import type { Lesson } from "./content/types";
import { award, type State } from "./store";
import { Bar, CountUp } from "./ui/Bits";
import { Icon } from "./ui/Logo";
import { confetti, setFocus, toast } from "./ui/fx";
import { sfx } from "./ui/sound";
import { setPrefs, usePrefs } from "./ui/prefs";

type Props = { s: State; setS: Dispatch<SetStateAction<State>> };
const norm = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/ς/g, "σ").trim();
const PASS = 0.6, PTS = 10, LET = "ABCDEFGH";
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const stars = (r: number) => (r >= 1 ? 3 : r >= 0.8 ? 2 : r >= PASS ? 1 : 0);
const Stars = ({ n, size = 16 }: { n: number; size?: number }) => <span className="inline-flex gap-0.5" aria-label={`${n} stelle su 3`}>{[0, 1, 2].map((k) => <span key={k} style={{ color: k < n ? "var(--gold)" : "var(--line)", animation: k < n ? `pop .5s ${k * 0.15}s var(--ease) both` : undefined, display: "inline-flex" }}><Icon n="star" size={size} fill={k < n} /></span>)}</span>;

export function Runner({ lesson, s, setS, close }: Props & { lesson: Lesson; close: () => void }) {
  const [i, setI] = useState(-1), [sel, setSel] = useState<number | null>(null), [txt, setTxt] = useState(""), [ok, setOk] = useState<boolean | null>(null), [good, setGood] = useState(0), [combo, setCombo] = useState(0), [sec, setSec] = useState(0);
  const prefs = usePrefs();
  const ex = lesson.exercises[i], n = lesson.exercises.length, running = i >= 0 && i < n;

  const check = () => {
    if (ex.type === "mcq" ? sel === null : !txt.trim()) return;
    const right = ex.type === "mcq" ? sel === ex.answer : ex.answers.some((a) => norm(a) === norm(txt));
    setOk(right);
    if (right) { setGood((g) => g + 1); setCombo((c) => c + 1); sfx("ok"); }
    else { setCombo(0); sfx("no"); setS((p) => ({ ...p, errors: [...p.errors, { id: `${lesson.id}:${i}:${Date.now()}`, cat: ex.cat, note: `${ex.prompt} — ${ex.explain}`, at: Date.now() }].slice(-300) })); }
  };
  const next = () => { setI(i + 1); setSel(null); setTxt(""); setOk(null); sfx("tap"); };
  const finish = () => {
    const prev = s.done[lesson.id]?.correct ?? 0, gain = Math.max(0, good - prev) * PTS;
    const passed = good / n >= PASS;
    setS((p) => ({ ...p, ...award(p, lesson.lang, gain), done: passed || p.done[lesson.id] ? { ...p.done, [lesson.id]: { correct: Math.max(good, prev), total: n, at: Date.now() } } : p.done }));
    close();
  };

  useEffect(() => { setFocus(true); return () => setFocus(false); }, []);
  useEffect(() => { if (!running) return; const id = setInterval(() => setSec((x) => x + 1), 1000); return () => clearInterval(id); }, [running]);
  useEffect(() => { if (i === n && n > 0) { sfx(good / n >= PASS ? "win" : "no"); if (good === n) confetti(1.2); } }, [i]); // eslint-disable-line
  useEffect(() => { // tastiera: 1-9 sceglie, Invio verifica / prosegue
    const k = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName ?? "";
      if (e.key === "Enter") { if (tag === "INPUT" || tag === "BUTTON" || tag === "TEXTAREA") return; if (i === -1 || (running && ok !== null)) next(); else if (running) check(); else if (i >= n) finish(); return; }
      if (running && ok === null && ex.type === "mcq" && /^[1-9]$/.test(e.key) && +e.key <= ex.options.length) setSel(+e.key - 1);
    };
    addEventListener("keydown", k); return () => removeEventListener("keydown", k);
  });

  const top = (
    <div className="flex items-center gap-3">
      <button aria-label="Esci dalla lezione" onClick={() => { if (running && !confirm("Uscire dalla lezione? I progressi di questa sessione andranno persi.")) return; close(); }} className="grid h-9 w-9 shrink-0 place-items-center rounded-full" style={{ background: "var(--surface-2)", border: 0 }}><Icon n="x" size={16} /></button>
      <div className="flex-1"><Bar value={i < 0 ? 0 : i >= n ? 100 : ((i + (ok !== null ? 1 : 0)) / n) * 100} gold={i >= n} /></div>
      {running && <span className="flex items-center gap-1 text-xs tabular-nums" style={{ color: "var(--muted)" }}><Icon n="clock" size={14} />{mmss(sec)}</span>}
      <button aria-label={prefs.sound ? "Disattiva i suoni" : "Attiva i suoni"} aria-pressed={prefs.sound} onClick={() => setPrefs({ sound: !prefs.sound })} className="grid h-9 w-9 shrink-0 place-items-center rounded-full" style={{ background: "var(--surface-2)", border: 0, color: prefs.sound ? "var(--accent)" : "var(--muted)" }}><Icon n={prefs.sound ? "volume" : "mute"} size={16} /></button>
    </div>);

  if (i === -1) return (
    <div className="mx-auto max-w-2xl space-y-4">{top}
      <section className="p-5 sm:p-6">
        <p className="text-sm" style={{ color: "var(--muted)" }}>{lesson.unit}</p>
        <h1 className="lez-t mt-1">{lesson.title}</h1>
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm" style={{ color: "var(--muted)" }}><span>{n} esercizi</span><span>circa {Math.max(1, Math.round(n * 0.5))} min</span><span>soglia {Math.round(PASS * 100)}%</span></p>
      </section>
      <div className="no-print flex justify-end"><button onClick={() => window.print()}>🖨 Stampa lezione</button></div>
      {lesson.theory.map((t) => <section key={t.heading} className="p-5"><h3>{t.heading}</h3><p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed">{t.body}</p></section>)}
      <div className="sticky bottom-3 z-10 flex gap-2"><button onClick={next} className="btn flex-1">Inizia gli esercizi</button><button onClick={close} className="btn-ghost">Indietro</button></div>
      <p className="text-center text-xs" style={{ color: "var(--muted)" }}>Tasti utili: 1–4 per scegliere, Invio per verificare e proseguire.</p>
    </div>);

  if (i >= n) { const r = good / n, st = stars(r), pass = r >= PASS, gain = Math.max(0, good - (s.done[lesson.id]?.correct ?? 0)) * PTS;
    return (
      <div className="mx-auto max-w-md space-y-4">{top}
        <section className="space-y-4 p-7 text-center" style={{ animation: "pop .6s var(--ease) both" }}>
          <Stars n={st} size={38} />
          <h1 className="lez-t">{pass ? (r === 1 ? "Perfetto" : "Lezione superata") : "Ci sei quasi"}</h1>
          <p className="font-serif text-6xl font-semibold leading-none"><CountUp to={good} /><span className="text-3xl opacity-50">/{n}</span></p>
          <p className="text-sm" style={{ color: "var(--muted)" }}>{pass ? `Tempo ${mmss(sec)} · ${gain > 0 ? `guadagni ${gain} XP` : "nessun XP nuovo: li avevi già presi"}.` : "Sotto il 60%: la lezione successiva resta bloccata. Rileggi la teoria e riprova."}</p>
        </section>
        <button onClick={finish} className="btn w-full">Concludi</button>
      </div>); }

  const correctMsg = ex.type === "mcq" ? `Risposta: ${LET[ex.answer]}. ${ex.options[ex.answer]}` : `Risposta: ${ex.answers[0]}`;
  return (
    <div className="mx-auto max-w-2xl space-y-4">{top}
      <section key={i} className="q-in space-y-4 p-5 sm:p-6">
        <div className="flex items-center justify-between text-xs font-semibold" style={{ color: "var(--muted)" }}>
          <span>Domanda {i + 1} di {n}</span>
          {combo >= 2 && <span key={combo} className="flex items-center gap-1 rounded-full px-2.5 py-1" style={{ background: "color-mix(in oklab, var(--gold) 22%, transparent)", color: "var(--gold)", animation: "pop .4s var(--ease)" }}><Icon n="flame" size={13} fill />{combo} di fila</span>}
        </div>
        <p className="classic text-[1.4rem]">{ex.prompt}</p>
        {ex.type === "mcq"
          ? <div className="grid gap-2.5">{ex.options.map((o, k) => {
              const st = ok === null ? (sel === k ? "sel" : "") : k === ex.answer ? "ok" : sel === k ? "no" : "dim";
              return <button key={k} disabled={ok !== null} data-s={st} onClick={(e) => { setSel(k); sfx("tap"); (e.currentTarget as HTMLElement).blur(); }} className="opt"><span className="opt-k">{LET[k]}</span><span className="classic min-w-0 flex-1 !text-[1.1rem]">{o}</span>{st === "ok" && <Icon n="check" size={18} />}{st === "no" && <Icon n="x" size={18} />}</button>;
            })}</div>
          : <input autoFocus value={txt} disabled={ok !== null} placeholder="Scrivi la risposta" onChange={(e) => setTxt(e.target.value)} onKeyDown={(e) => e.key === "Enter" && ok === null && check()} className="classic w-full px-4 py-3" />}
      </section>
      {ok !== null && <div className="fb msg-in" data-ok={ok} role="status">
        <p className="flex items-center gap-2 font-semibold"><Icon n={ok ? "check" : "x"} size={18} />{ok ? "Corretto" : "Non corretto"}</p>
        {!ok && <p className="mt-1 text-sm font-semibold">{correctMsg}</p>}
        <p className="mt-1 text-sm">{ex.explain}</p>
        {ex.type === "type" && <p className="mt-1 text-xs opacity-70">Il controllo ignora macron e accenti.</p>}
      </div>}
      {ok === null ? <button onClick={check} disabled={ex.type === "mcq" ? sel === null : !txt.trim()} className="btn w-full">Verifica</button>
        : <button onClick={next} className="btn w-full">{i + 1 >= n ? "Vedi risultato" : "Avanti"}</button>}
    </div>);
}

export default function Path({ s, setS }: Props) {
  const [open, setOpen] = useState<Lesson | null>(null), [busy, setBusy] = useState<string | null>(null);
  const views = slotsFor(s.lang, s.gen), doneN = views.filter((v) => s.done[v.slot.id]).length;
  const cur = views.findIndex((v, k) => !s.done[v.slot.id] && (k === 0 || s.done[views[k - 1].slot.id]));
  const openAt = async (k: number) => {
    const v = views[k];
    if (k > 0 && !s.done[views[k - 1].slot.id]) { toast(`Completa prima «${views[k - 1].slot.title}»`); return; }
    if (v.lesson) { setOpen(v.lesson); return; }
    setBusy(v.slot.id); toast("Preparo la lezione con l'AI…");
    const r = await genLesson(v.slot); setBusy(null);
    if ("error" in r) { toast(r.error, "err"); return; }
    setS((p) => ({ ...p, gen: { ...p.gen, [v.slot.id]: r } })); setOpen(r);
  };
  if (open) return <div className="space-y-3">{open.generated && <p className="note-ai" role="note">✨ Lezione generata dall'AI al momento: la forma è controllata, il contenuto no. Confrontala con il manuale.</p>}<Runner lesson={open} s={s} setS={setS} close={() => setOpen(null)} /></div>;
  const units: { name: string; items: number[] }[] = [];
  views.forEach((v, k) => { const u = units[units.length - 1]; if (u && u.name === v.slot.unit) u.items.push(k); else units.push({ name: v.slot.unit, items: [k] }); });
  const OFF = [0, 46, 74, 46, 0, -46, -74, -46];
  return (
    <div className="space-y-5">
      <section className="p-5">
        <div className="flex items-end justify-between gap-3"><div><p className="text-sm" style={{ color: "var(--muted)" }}>Il tuo percorso</p><h2 className="m-0"><CountUp to={doneN} /> di {views.length} lezioni</h2></div>
          {cur >= 0 && <button onClick={() => openAt(cur)} className="btn !px-4 !py-2 text-sm">Continua</button>}</div>
        <div className="mt-3"><Bar value={(doneN / views.length) * 100} /></div>
        <p className="mt-3 text-xs" style={{ color: "var(--muted)" }}>✨ = lezione generata dall'AI alla prima apertura (non verificata). Le altre sono scritte e controllate.</p>
      </section>
      {units.map((u) => { const [n, name] = u.name.split(" · "), d = u.items.filter((k) => s.done[views[k].slot.id]).length;
        return <div key={u.name}>
          <div className="duo-unit"><div><small>{n}</small><h3>{name}</h3></div><span>{d}/{u.items.length}</span></div>
          <div className="duo-path">{u.items.map((k, j) => { const v = views[k], dn = s.done[v.slot.id], locked = k > 0 && !s.done[views[k - 1].slot.id], isCur = k === cur;
            return <div key={v.slot.id} className="duo-step" style={{ transform: `translateX(${OFF[j % 8]}px)` }}>
              {isCur && <span className="duo-start">INIZIA</span>}
              <button className="duo-node" data-s={dn ? "done" : locked ? "locked" : "open"} data-cur={isCur} data-gen={!v.lesson && !locked} aria-label={`${v.slot.title}${dn ? ", completata" : locked ? ", bloccata" : ""}`} onClick={() => openAt(k)} data-no-ripple>
                {busy === v.slot.id ? <span className="duo-spin" /> : dn ? <Icon n="check" size={30} /> : locked ? <Icon n="lock" size={26} /> : v.lesson ? <b>{k + 1}</b> : <span aria-hidden="true">✨</span>}</button>
              <span className="duo-label">{v.slot.title}</span>{dn && <Stars n={stars(dn.correct / dn.total)} size={12} />}
            </div>; })}</div>
        </div>; })}
    </div>);
}
