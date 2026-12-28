import { CATEGORY_LABEL, GROUP_STATUS_LABEL, PROPOSAL_STATUS_LABEL, REPORT_STATUS_LABEL, SEDE_LABEL, STAGE_LABEL } from "../domain/labels";
import { MAIN_PATH } from "../domain/workflow";
import type { GroupView, HistoryView, InitiativeView, ProposalView, ReportView, UpdateView } from "../services/views";
import type { ProposalStatus } from "../domain/types";
import { Demo, Link, Pill } from "./kit";

export const fmt = (d: string) => new Date(d).toLocaleDateString("it-IT", { day: "numeric", month: "short", year: "numeric" });

const statusTone = (s: string) => (["realizzata", "risolta", "risolto", "conclusa", "approvata"].includes(s) ? "mint" : ["non_realizzabile", "respinta", "nascosta"].includes(s) ? "pink" : ["in_realizzazione", "in_corso", "presa_in_carico"].includes(s) ? "violet" : "yellow");

export const ProposalStatusPill = ({ s }: { s: ProposalStatus }) => <Pill tone={statusTone(s)}>{PROPOSAL_STATUS_LABEL[s]}</Pill>;

export function Where({ category, sede, topic }: { category: keyof typeof CATEGORY_LABEL; sede: keyof typeof SEDE_LABEL; topic: string }) {
  return <span className="meta"><Pill>{CATEGORY_LABEL[category]}</Pill><Pill>{topic}</Pill>{sede !== "non_pertinente" && <Pill>{SEDE_LABEL[sede]}</Pill>}</span>;
}

export function GroupItem({ g }: { g: GroupView }) {
  return (
    <Link to={`/problemi/${g.id}`} className="item">
      <div className="meta"><Pill tone={statusTone(g.status)}>{GROUP_STATUS_LABEL[g.status]}</Pill>{g.widelyReported && <Pill tone="pink">Segnalato da più persone</Pill>}{g.demo && <Demo />}</div>
      <h3>{g.title}</h3><p>{g.summary}</p>
      <div style={{ marginTop: 8 }}><Where {...g} /></div>
    </Link>
  );
}

export function ReportItem({ r }: { r: ReportView }) {
  return (
    <Link to={`/segnalazioni/${r.id}`} className="item">
      <div className="meta"><Pill tone={statusTone(r.status)}>{REPORT_STATUS_LABEL[r.status]}</Pill>{r.visibility === "riservata" && <Pill tone="violet">🔒 Riservata</Pill>}{r.demo && <Demo />}<small>{fmt(r.date)}</small></div>
      <h3>{r.title}</h3><p>{r.description.length > 150 ? r.description.slice(0, 150) + "…" : r.description}</p>
      <div style={{ marginTop: 8 }}><Where {...r} /></div>
    </Link>
  );
}

export function ProgressBar({ status }: { status: ProposalStatus }) {
  const idx = MAIN_PATH.indexOf(status);
  if (status === "bozza") return <p className="hint">Bozza: non ancora inviata.</p>;
  if (idx < 0) return null;
  return <div className="progress" role="img" aria-label={`Avanzamento: ${PROPOSAL_STATUS_LABEL[status]}`}>{MAIN_PATH.map((s, i) => <i key={s} className={i < idx ? "on" : i === idx ? "now" : ""} title={PROPOSAL_STATUS_LABEL[s]} />)}</div>;
}

export function ProposalItem({ p }: { p: ProposalView }) {
  const max = 30;
  return (
    <Link to={`/proposte/${p.id}`} className="item">
      <div className="meta"><ProposalStatusPill s={p.status} />{p.wantsCollaborators && <Pill tone="mint">Cerca collaboratori</Pill>}{p.moderation !== "approvata" && p.mine && <Pill tone="yellow">Moderazione: {p.moderation === "in_revisione" ? "in revisione" : p.moderation === "respinta" ? "da correggere" : p.moderation}</Pill>}{p.demo && <Demo />}</div>
      <h3>{p.title}</h3><p>{p.problem.length > 130 ? p.problem.slice(0, 130) + "…" : p.problem}</p>
      <ProgressBar status={p.status} />
      <div className="support"><span className="meter" aria-hidden><i style={{ width: `${Math.min(100, (p.supportCount / max) * 100)}%` }} /></span><b>{p.supportCount}</b><small>sostegni</small></div>
    </Link>
  );
}

export function InitiativeItem({ i }: { i: InitiativeView }) {
  const done = i.tasks.filter((t) => t.status === "completata").length;
  return (
    <Link to={`/iniziative/${i.id}`} className="item">
      <div className="meta"><Pill tone={statusTone(i.stage)}>{STAGE_LABEL[i.stage]}</Pill>{i.demo && <Demo />}</div>
      <h3>{i.title}</h3><p>{i.description}</p>
      {i.tasks.length > 0 && <div className="support" style={{ marginTop: 8 }}><span className="meter"><i style={{ width: `${(done / i.tasks.length) * 100}%` }} /></span><small>{done}/{i.tasks.length} attività</small></div>}
    </Link>
  );
}

export function History({ items }: { items: HistoryView[] }) {
  if (!items.length) return null;
  const label = (s: string) => (PROPOSAL_STATUS_LABEL as Record<string, string>)[s] ?? (REPORT_STATUS_LABEL as Record<string, string>)[s] ?? (STAGE_LABEL as Record<string, string>)[s] ?? s;
  return (
    <ul className="timeline">{items.map((h) => (
      <li key={h.id}><b>{label(h.to)}</b> <small>{fmt(h.date)} · ruolo: {h.actorRole}{h.demo ? " · esempio dimostrativo" : ""}</small><div>{h.reason}</div></li>
    ))}</ul>
  );
}

export function UpdateItem({ u }: { u: UpdateView }) {
  return (
    <article className="panel">
      <div className="meta"><Pill tone={u.kind === "risultato" ? "mint" : "violet"}>{u.kind === "risultato" ? "Risultato" : "Aggiornamento"}</Pill>{u.demo && <Demo />}<small>{fmt(u.date)}</small></div>
      <h3 style={{ marginTop: 6 }}>{u.title}</h3><p>{u.body}</p>
      <small><Link to={`/proposte/${u.proposalId}`}>{u.proposalTitle}</Link></small>
    </article>
  );
}

export const Journey = () => (
  <div className="journey" aria-label="Il percorso di CAV-Pulse">
    {[["1", "Segnalazione", "descrivi un problema"], ["2", "Problema", "riconosciuto e raggruppato"], ["3", "Proposta", "una soluzione concreta"], ["4", "Iniziativa", "si realizza insieme"], ["5", "Risultato", "verificabile"]].map(([n, t, s]) => (
      <div className="step" key={n}><div className="dot">{n}</div><b>{t}</b><small>{s}</small></div>
    ))}
  </div>
);
