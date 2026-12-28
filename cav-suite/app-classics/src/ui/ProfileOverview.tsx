// Panoramica del profilo: statistiche, attività degli ultimi 14 giorni, progresso di rango e medaglie.
import { badges } from "../badges";
import { rank, today, type State } from "../store";

const pad = (n: number) => String(n).padStart(2, "0");
const days = (n: number) => Array.from({ length: n }, (_, i) => { const d = new Date(Date.now() - (n - 1 - i) * 864e5); return { key: d.toLocaleDateString("sv"), label: `${pad(d.getDate())}/${pad(d.getMonth() + 1)}` }; });

export default function ProfileOverview({ s }: { s: State }) {
  const total = s.xp.lat + s.xp.grc, rk = rank(total);
  const pct = rk.next ? Math.min(100, ((total - rk.from) / (rk.next - rk.from)) * 100) : 100;
  const lessons = Object.keys(s.done).filter((k) => !k.startsWith("ex-")).length, exercises = Object.keys(s.done).filter((k) => k.startsWith("ex-")).length;
  const series = days(14).map((d) => ({ ...d, xp: s.xpLog?.[d.key] ?? 0 })), max = Math.max(1, ...series.map((x) => x.xp));
  const b = badges(s), won = b.filter(([, , ok]) => ok).length;
  const tiles: [string, string | number, string][] = [
    ["XP totali", total, "accumulati con risposte corrette"],
    ["Rango", rk.name, rk.next ? `prossimo: ${rk.next} XP` : "massimo raggiunto"],
    ["Serie", `${s.streak ?? 0} gg`, "giorni consecutivi di studio"],
    ["Lezioni", lessons, "completate"],
    ["Esercitazioni", exercises, "completate"],
    ["Vocabolario", s.vocab.length, "parole salvate"],
  ];
  return <section className="po space-y-4 p-4 sm:p-5" aria-label="Panoramica del profilo">
    <div className="po-tiles">{tiles.map(([l, v, sub], i) => <div key={l} className="po-tile" style={{ animationDelay: `${i * 60}ms` }}>
      <small>{l}</small><b>{v}</b><span>{sub}</span></div>)}</div>

    <div className="po-rank"><div className="flex items-baseline justify-between"><b>{rk.name}</b><small style={{ color: "var(--muted)" }}>{rk.next ? `${total} / ${rk.next} XP` : "rango massimo"}</small></div>
      <div className="po-bar"><i style={{ width: `${pct}%` }} /></div></div>

    <div className="po-activity"><div className="flex items-baseline justify-between"><b>Ultimi 14 giorni</b><small style={{ color: "var(--muted)" }}>XP per giorno</small></div>
      <div className="po-bars" role="img" aria-label={`XP degli ultimi 14 giorni: ${series.map((x) => x.xp).join(", ")}`}>
        {series.map((x) => <div key={x.key} className="po-col" title={`${x.label}: ${x.xp} XP`}><i style={{ height: `${Math.max(4, (x.xp / max) * 100)}%` }} data-today={x.key === today()} /><small>{x.label.slice(0, 2)}</small></div>)}
      </div></div>

    <div className="po-badges"><div className="flex items-baseline justify-between"><b>Medaglie</b><small style={{ color: "var(--muted)" }}>{won} di {b.length}</small></div>
      <ul className="po-badge-grid">{b.map(([name, hint, ok], i) => <li key={name} data-ok={ok} style={{ animationDelay: `${i * 70}ms` }}>
        <span aria-hidden="true">{ok ? "🏅" : "🔒"}</span><div><b>{name}</b><small>{hint}</small></div></li>)}</ul></div>
  </section>;
}
