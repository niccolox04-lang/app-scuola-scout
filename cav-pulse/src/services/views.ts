/**
 * Proiezioni restituite all'interfaccia. Nessuna vista pubblica contiene l'identificativo
 * dell'autore, di chi sostiene o di chi collabora.
 */
import { CONFIG } from "../config";
import { isModerator } from "../domain/permissions";
import type { Initiative, Proposal, ProposalStatus, Report, ReportGroup, StatusChange, Task, Update } from "../domain/types";
import { allowedTransitions, COLLABORABLE, SUPPORTABLE } from "../domain/workflow";
import { can } from "../domain/permissions";
import type { Ctx } from "./context";

const PUBLIC_REPORT = ["pubblicata", "presa_in_carico", "risolta"];
export const isPublicReport = (r: Report) => r.visibility === "standard" && PUBLIC_REPORT.includes(r.status);
export const isPublicProposal = (p: Proposal) => p.moderation === "approvata" && p.status !== "bozza";

export const canSeeReport = (ctx: Ctx, r: Report) => isPublicReport(r) || r.authorId === ctx.actor.id || isModerator(ctx.actor.role);
export const canSeeProposal = (ctx: Ctx, p: Proposal) =>
  isPublicProposal(p) || p.authorId === ctx.actor.id || p.referentId === ctx.actor.id || (isModerator(ctx.actor.role) && p.moderation !== "non_inviata");

/** Le date pubbliche sono arrotondate al giorno, per non permettere correlazioni orarie. */
const day = (isoDate: string) => isoDate.slice(0, 10);

export function historyView(ctx: Ctx, targetType: StatusChange["targetType"], targetId: string) {
  return ctx.db.statusHistory
    .filter((h) => h.targetType === targetType && h.targetId === targetId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((h) => ({ id: h.id, from: h.from, to: h.to, reason: h.reason, actorRole: h.actorRole, date: day(h.createdAt), demo: h.demo }));
}
export type HistoryView = ReturnType<typeof historyView>[number];

export function reportView(ctx: Ctx, r: Report) {
  const mine = r.authorId === ctx.actor.id;
  const mod = isModerator(ctx.actor.role);
  const image = r.imageId && (mine || mod || (r.imageApproved && isPublicReport(r)))
    ? ctx.db.reportImages.find((i) => i.id === r.imageId)?.dataUrl ?? null : null;
  const group = r.groupId ? ctx.db.reportGroups.find((g) => g.id === r.groupId) : undefined;
  return {
    id: r.id, title: r.title, description: r.description, category: r.category, sede: r.sede, topic: r.topic,
    visibility: r.visibility, status: r.status, groupId: group?.id ?? null, groupTitle: group?.title ?? null,
    date: day(r.createdAt), mine, image,
    imageApproved: r.imageApproved,
    moderationNote: mine || mod ? r.moderationNote : null,
    flags: mod ? r.flags : [],
    history: mine || mod ? historyView(ctx, "report", r.id) : [],
    demo: r.demo,
  };
}
export type ReportView = ReturnType<typeof reportView>;

export function groupView(ctx: Ctx, g: ReportGroup) {
  const linked = ctx.db.reports.filter((r) => r.groupId === g.id);
  const open = linked.filter(isPublicReport);
  const authors = new Set(open.map((r) => r.authorId)).size;
  const mod = isModerator(ctx.actor.role);
  return {
    id: g.id, title: g.title, summary: g.summary, category: g.category, sede: g.sede, topic: g.topic, status: g.status,
    date: day(g.updatedAt),
    widelyReported: authors >= CONFIG.anonymityThreshold,
    reports: open.map((r) => reportView(ctx, r)),
    /** Solo per chi modera: conteggio completo, comprese le riservate. */
    totalLinked: mod ? linked.length : null,
    proposalIds: ctx.db.proposals.filter((p) => p.groupId === g.id && isPublicProposal(p)).map((p) => p.id),
    demo: g.demo,
  };
}
export type GroupView = ReturnType<typeof groupView>;

export function updateView(ctx: Ctx, u: Update) {
  return {
    id: u.id, proposalId: u.proposalId, proposalTitle: ctx.db.proposals.find((p) => p.id === u.proposalId)?.title ?? "",
    kind: u.kind, title: u.title, body: u.body, authorRole: u.authorRole, date: day(u.createdAt), demo: u.demo,
  };
}
export type UpdateView = ReturnType<typeof updateView>;

export function proposalView(ctx: Ctx, p: Proposal) {
  const mine = p.authorId === ctx.actor.id;
  const mod = isModerator(ctx.actor.role);
  const assigned = p.referentId === ctx.actor.id && ctx.actor.role === "referente";
  const supports = ctx.db.supports.filter((s) => s.proposalId === p.id);
  const membership = ctx.db.memberships.find((m) => m.proposalId === p.id && m.userId === ctx.actor.id && m.status !== "ritirata");
  const open = isPublicProposal(p);
  const student = ctx.actor.role === "studente";
  let transitions: ProposalStatus[] = allowedTransitions(p, ctx.actor);
  if (!(open || (mine && p.status === "bozza"))) transitions = [];
  // L'invio della bozza ha un percorso dedicato (submit).
  if (p.status === "bozza") transitions = transitions.filter((t) => t !== "raccolta_sostegno");
  return {
    id: p.id, title: p.title, problem: p.problem, solution: p.solution, benefits: p.benefits, resources: p.resources, difficulties: p.difficulties,
    kind: p.kind, category: p.category, sede: p.sede, topic: p.topic, status: p.status, moderation: p.moderation,
    moderationNote: mine || mod ? p.moderationNote : null,
    wantsCollaborators: p.wantsCollaborators, collaboratorSkills: p.collaboratorSkills,
    date: day(p.createdAt), updatedDate: day(p.updatedAt), mine,
    groupId: p.groupId, groupTitle: ctx.db.reportGroups.find((g) => g.id === p.groupId)?.title ?? null,
    hasReferent: !!p.referentId,
    referentId: mod ? p.referentId : null,
    assignedToMe: assigned,
    supportCount: supports.length,
    supportedByMe: supports.some((s) => s.userId === ctx.actor.id),
    canSupport: student && !mine && open && SUPPORTABLE.includes(p.status),
    canCollaborate: student && !mine && open && p.wantsCollaborators && COLLABORABLE.includes(p.status) && !membership,
    myCollaboration: membership ? { id: membership.id, status: membership.status, area: membership.area } : null,
    transitions,
    canPostUpdate: open && (assigned || ctx.actor.role === "admin"),
    canManageCollaborations: assigned || ctx.actor.role === "admin" || (can(ctx.actor.role, "moderation.review") && !p.referentId),
    initiativeId: ctx.db.initiatives.find((i) => i.proposalId === p.id)?.id ?? null,
    history: historyView(ctx, "proposal", p.id),
    updates: ctx.db.updates.filter((u) => u.proposalId === p.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((u) => updateView(ctx, u)),
    demo: p.demo,
  };
}
export type ProposalView = ReturnType<typeof proposalView>;

export const canManageInitiative = (ctx: Ctx, i: Initiative) =>
  ctx.actor.role === "admin" || (ctx.actor.role === "referente" && i.referentId === ctx.actor.id);

export function initiativeView(ctx: Ctx, i: Initiative) {
  const p = ctx.db.proposals.find((x) => x.id === i.proposalId)!;
  const manage = canManageInitiative(ctx, i);
  const member = p.authorId === ctx.actor.id || ctx.db.memberships.some((m) => m.proposalId === p.id && m.userId === ctx.actor.id && m.status === "accettata");
  const task = (t: Task) => ({
    id: t.id, title: t.title, status: t.status,
    mine: t.assigneeId === ctx.actor.id,
    assignee: manage && t.assigneeId ? ctx.db.profiles.find((x) => x.id === t.assigneeId)?.alias ?? null : null,
  });
  return {
    id: i.id, proposalId: i.proposalId, proposalTitle: p.title, title: i.title, description: i.description, stage: i.stage, outcome: i.outcome,
    category: p.category, sede: p.sede, topic: p.topic, proposalStatus: p.status, wantsCollaborators: p.wantsCollaborators,
    date: day(i.updatedAt), canManage: manage, isMember: member,
    tasks: ctx.db.tasks.filter((t) => t.initiativeId === i.id).map(task),
    updates: ctx.db.updates.filter((u) => u.proposalId === p.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((u) => updateView(ctx, u)),
    history: historyView(ctx, "initiative", i.id),
    demo: i.demo,
  };
}
export type InitiativeView = ReturnType<typeof initiativeView>;
