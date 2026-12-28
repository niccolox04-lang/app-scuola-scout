import { useState } from "react";
import type { Lang, State } from "../store";
import { today } from "../store";
import { QUOTES, dayNo } from "../daily";
import ety from "../discover/etymology.json";
import { toast } from "./fx";

type Ety = { word: string; origin?: string; parts?: { form: string; gloss: string }[]; note?: string; family?: string[] };
const ETY = ety as unknown as Ety[];

export function QuoteCard({ lang }: { lang: Lang }) {
  const list = QUOTES[lang], [k, setK] = useState(0), q = list[(dayNo() + k) % list.length];
  const copy = () => { void navigator.clipboard?.writeText(`${q.t} — ${q.tr}`).then(() => toast("Frase copiata", "ok"), () => undefined); };
  return (
    <section className="relative overflow-hidden p-5" key={lang}>
      <div className="pointer-events-none absolute -left-1 -top-6 select-none font-serif text-8xl leading-none opacity-10" style={{ color: "var(--accent)" }} aria-hidden="true">“</div>
      <p className="text-xs font-semibold" style={{ color: "var(--muted)" }}>{k === 0 ? "Frase del giorno" : "Un'altra frase"}</p>
      <p key={k} className="classic mt-2 text-[1.45rem] italic" style={{ animation: "rise .5s var(--ease) both" }}>{q.t}</p>
      <p className="mt-1 text-sm">{q.tr}</p>
      <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>{q.by}</p>
      <div className="mt-3 flex gap-2">
        <button onClick={() => setK(k + 1)} className="rounded-lg border px-2.5 py-1 text-xs">Un'altra</button>
        <button onClick={copy} className="rounded-lg border px-2.5 py-1 text-xs">Copia</button>
      </div>
    </section>);
}

export function WordCard() {
  const w = ETY.length ? ETY[dayNo() % ETY.length] : null;
  if (!w) return null;
  return (
    <section className="p-5">
      <p className="text-xs font-semibold" style={{ color: "var(--muted)" }}>Parola del giorno</p>
      <h3 className="mt-1 text-2xl">{w.word}</h3>
      {w.origin && <p className="text-sm" style={{ color: "var(--accent)" }}>{w.origin}</p>}
      {w.parts && <div className="mt-2 flex flex-wrap gap-1.5">{w.parts.map((p) => <span key={p.form} className="rounded-full px-2.5 py-1 text-xs" style={{ background: "var(--surface-2)" }}><b className="font-serif text-sm">{p.form}</b> · {p.gloss}</span>)}</div>}
      {w.note && <p className="mt-2 text-sm" style={{ color: "var(--muted)" }}>{w.note}</p>}
    </section>);
}

const DAYS = ["D", "L", "M", "M", "G", "V", "S"];
export function WeekChart({ s }: { s: State }) {
  const goal = s.profile?.dailyGoal ?? 20, now = new Date();
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(now); d.setDate(now.getDate() - (6 - i)); return { k: d.toLocaleDateString("sv"), l: DAYS[d.getDay()], v: s.xpLog?.[d.toLocaleDateString("sv")] ?? 0 }; });
  const max = Math.max(goal, ...days.map((d) => d.v)), total = days.reduce((a, d) => a + d.v, 0), t = today();
  return (
    <section className="p-5">
      <div className="flex items-baseline justify-between"><p className="text-xs font-semibold" style={{ color: "var(--muted)" }}>Ultimi 7 giorni</p><p className="text-xs tabular-nums"><b>{total}</b> XP</p></div>
      <div className="relative mt-3 flex h-24 items-end gap-2">
        <div className="absolute inset-x-0 border-t border-dashed" style={{ bottom: `${(goal / max) * 100}%`, borderColor: "var(--line)" }} title={`Obiettivo ${goal} XP`} />
        {days.map((d, i) => (
          <div key={d.k} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
            <div className="w-full rounded-t-md" title={`${d.v} XP`} style={{ height: `${Math.max(d.v ? 6 : 3, (d.v / max) * 100)}%`, background: d.k === t ? "var(--gold)" : d.v >= goal ? "var(--accent)" : d.v ? "color-mix(in oklab, var(--accent) 55%, transparent)" : "var(--surface-2)", transformOrigin: "bottom", animation: `growY .7s ${i * 0.06}s var(--ease) both` }} />
            <span className="text-[10px] font-semibold" style={{ color: d.k === t ? "var(--text)" : "var(--muted)" }}>{d.l}</span>
          </div>))}
      </div>
    </section>);
}

// Calendario dello studio: 15 settimane, intensità = XP del giorno
export function Heat({ s }: { s: State }) {
  const goal = s.profile?.dailyGoal ?? 20, W = 15, end = new Date(), dow = (end.getDay() + 6) % 7; // lunedì = 0
  const start = new Date(end); start.setDate(end.getDate() - dow - (W - 1) * 7);
  const cells: { k: string; v: number; fut: boolean }[] = [];
  for (let i = 0; i < W * 7; i++) { const d = new Date(start); d.setDate(start.getDate() + i); const k = d.toLocaleDateString("sv"); cells.push({ k, v: s.xpLog?.[k] ?? 0, fut: d > end }); }
  const lvl = (v: number) => (v <= 0 ? 0 : v < goal * 0.5 ? 1 : v < goal ? 2 : v < goal * 2 ? 3 : 4);
  const active = cells.filter((c) => c.v > 0).length;
  return (
    <section className="p-4">
      <div className="flex items-baseline justify-between"><h2 className="m-0">Calendario</h2><p className="text-xs" style={{ color: "var(--muted)" }}>{active} giorni di studio in {W} settimane</p></div>
      <div className="mt-3 grid grid-flow-col grid-rows-7 gap-1" style={{ gridTemplateRows: "repeat(7, minmax(0, 1fr))" }}>
        {cells.map((c, i) => <span key={c.k} title={`${c.k}: ${c.v} XP`} className="heat" data-l={c.fut ? "f" : lvl(c.v)} style={{ animationDelay: `${(i % 7) * 20 + Math.floor(i / 7) * 14}ms` }} />)}
      </div>
      <div className="mt-2 flex items-center justify-end gap-1 text-[10px]" style={{ color: "var(--muted)" }}>meno {[0, 1, 2, 3, 4].map((l) => <span key={l} className="heat" data-l={l} style={{ width: 11, height: 11, animation: "none" }} />)} più</div>
    </section>);
}
