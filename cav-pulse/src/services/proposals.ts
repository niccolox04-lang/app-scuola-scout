import { conflict, forbidden, invalid, notFound } from "../domain/errors";
import { AVAILABILITY, COLLAB_AREAS, PROPOSAL_STATUS_LABEL } from "../domain/labels";
import { can, isModerator } from "../domain/permissions";
import { PROPOSAL_STATUSES, type Proposal, type ProposalStatus } from "../domain/types";
import { oneOf, PROPOSAL_KINDS, PROPOSAL_RULES, validateClassification, validateReason, validateTexts } from "../domain/validation";
import { allowedTransitions, COLLABORABLE, SUPPORTABLE } from "../domain/workflow";
import { audit, byId, history, iso, newId, rateLimit, requireNotSuspended, requirePermission, type Ctx } from "./context";
import { matches, type Filters } from "./reports";
import { canSeeProposal, isPublicProposal, proposalView } from "./views";

export interface ProposalInput {
  title: string; problem: string; solution: string; benefits: string; resources: string; difficulties: string;
  kind: string; category: string; sede: string; topic: string;
  groupId?: string | null;
  wantsCollaborators: boolean;
  collaboratorSkills: string[];
}

function parse(ctx: Ctx, input: ProposalInput) {
  const { values } = validateTexts({
    title: input.title, problem: input.problem, solution: input.solution,
    benefits: input.benefits, resources: input.resources, difficulties: input.difficulties,
  }, PROPOSAL_RULES);
  const cls = validateClassification(input);
  const kind = oneOf(input.kind, PROPOSAL_KINDS, "kind");
  const groupId = input.groupId || null;
  if (groupId) byId(ctx.db.reportGroups, groupId);
  const wants = input.wantsCollaborators === true;
  const skills = wants ? [...new Set(input.collaboratorSkills ?? [])].filter((s) => COLLAB_AREAS.includes(s)) : [];
  if (wants && !skills.length) throw invalid("Controlla i campi evidenziati.", { collaboratorSkills: "Scegli almeno un ambito di collaborazione." });
  return { ...values, ...cls, kind, groupId, wantsCollaborators: wants, collaboratorSkills: skills };
}

export function createDraft(ctx: Ctx, input: ProposalInput) {
  requirePermission(ctx, "proposal.create");
  requireNotSuspended(ctx);
  const data = parse(ctx, input);
  rateLimit(ctx, "proposal.create");
  const p: Proposal = {
    id: newId("p"), authorId: ctx.actor.id, ...data, status: "bozza", moderation: "non_inviata", moderationNote: null,
    referentId: null, createdAt: iso(ctx), updatedAt: iso(ctx), demo: true,
  };
  ctx.db.proposals.push(p);
  return proposalView(ctx, p);
}

function ownDraft(ctx: Ctx, id: string): Proposal {
  const p = byId(ctx.db.proposals, id);
  if (p.authorId !== ctx.actor.id) throw forbidden();
  if (p.status !== "bozza") throw conflict("Si possono modificare solo le bozze.");
  return p;
}

export function updateDraft(ctx: Ctx, id: string, input: ProposalInput) {
  requirePermission(ctx, "proposal.create");
  requireNotSuspended(ctx);
  const p = ownDraft(ctx, id);
  Object.assign(p, parse(ctx, input), { updatedAt: iso(ctx) });
  return proposalView(ctx, p);
}

export function submitProposal(ctx: Ctx, id: string) {
  requirePermission(ctx, "proposal.create");
  requireNotSuspended(ctx);
  const p = ownDraft(ctx, id);
  history(ctx, "proposal", p.id, "bozza", "raccolta_sostegno", "Proposta inviata: visibile dopo la moderazione.");
  Object.assign(p, { status: "raccolta_sostegno", moderation: "in_revisione", moderationNote: null, updatedAt: iso(ctx) });
  return proposalView(ctx, p);
}

export function listProposals(ctx: Ctx, f?: Filters & { needsCollaborators?: boolean; sort?: "sostegno" | "recenti" }) {
  const list = ctx.db.proposals
    .filter((p) => isPublicProposal(p) && matches(p, `${p.title} ${p.problem} ${p.solution}`, f))
    .filter((p) => !f?.needsCollaborators || (p.wantsCollaborators && COLLABORABLE.includes(p.status)))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((p) => proposalView(ctx, p));
  return f?.sort === "recenti" ? list : list.sort((a, b) => b.supportCount - a.supportCount);
}

export function myProposals(ctx: Ctx) {
  return ctx.db.proposals.filter((p) => p.authorId === ctx.actor.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((p) => proposalView(ctx, p));
}

export function getProposal(ctx: Ctx, id: string) {
  const p = byId(ctx.db.proposals, id);
  if (!canSeeProposal(ctx, p)) throw notFound();
  return proposalView(ctx, p);
}

export function toggleSupport(ctx: Ctx, proposalId: string) {
  requirePermission(ctx, "proposal.support");
  requireNotSuspended(ctx);
  const p = byId(ctx.db.proposals, proposalId);
  if (!isPublicProposal(p)) throw notFound();
  if (p.authorId === ctx.actor.id) throw forbidden("Non puoi sostenere una tua proposta.");
  if (!SUPPORTABLE.includes(p.status)) throw conflict("La raccolta di sostegno per questa proposta è chiusa.");
  rateLimit(ctx, "support.toggle");
  const mine = ctx.db.supports.findIndex((s) => s.proposalId === p.id && s.userId === ctx.actor.id);
  if (mine >= 0) ctx.db.supports.splice(mine, 1);
  else ctx.db.supports.push({ id: newId("s"), proposalId: p.id, userId: ctx.actor.id, createdAt: iso(ctx) });
  return proposalView(ctx, p);
}

export function changeStatus(ctx: Ctx, proposalId: string, to: ProposalStatus, reason: string) {
  const p = byId(ctx.db.proposals, proposalId);
  if (!canSeeProposal(ctx, p)) throw notFound();
  oneOf(to, PROPOSAL_STATUSES, "status");
  if (p.status === "bozza" && to === "raccolta_sostegno") return submitProposal(ctx, proposalId);
  if (!allowedTransitions(p, ctx.actor).includes(to))
    throw forbidden(`Passaggio da “${PROPOSAL_STATUS_LABEL[p.status]}” a “${PROPOSAL_STATUS_LABEL[to]}” non consentito al tuo ruolo.`);
  if (p.status !== "bozza" && p.moderation !== "approvata") throw conflict("La proposta deve prima superare la moderazione.");
  if (to === "trasferita_referente" && !p.referentId) throw conflict("Assegna prima un referente competente.");
  const why = validateReason(reason);
  history(ctx, "proposal", p.id, p.status, to, why);
  audit(ctx, "proposta.stato", "proposal", p.id, `${p.status} → ${to}`);
  p.status = to;
  p.updatedAt = iso(ctx);
  if (p.groupId && to === "realizzata") {
    const g = ctx.db.reportGroups.find((x) => x.id === p.groupId);
    if (g) g.status = "risolto";
  }
  return proposalView(ctx, p);
}

export function assignReferent(ctx: Ctx, proposalId: string, referentId: string) {
  requirePermission(ctx, "proposal.assign");
  const p = byId(ctx.db.proposals, proposalId);
  if (!isPublicProposal(p)) throw conflict("La proposta deve prima superare la moderazione.");
  const ref = byId(ctx.db.profiles, referentId);
  if (ref.role !== "referente" || !ref.active) throw invalid("La persona scelta non è un referente attivo.");
  p.referentId = ref.id;
  p.updatedAt = iso(ctx);
  ctx.db.initiatives.filter((i) => i.proposalId === p.id).forEach((i) => (i.referentId = ref.id));
  audit(ctx, "proposta.referente", "proposal", p.id, ref.alias);
  return proposalView(ctx, p);
}

export function requestCollaboration(ctx: Ctx, proposalId: string, area: string, availability: string) {
  requirePermission(ctx, "proposal.collaborate");
  requireNotSuspended(ctx);
  const p = byId(ctx.db.proposals, proposalId);
  if (!isPublicProposal(p)) throw notFound();
  if (p.authorId === ctx.actor.id) throw conflict("Sei già parte di questa proposta.");
  if (!p.wantsCollaborators || !COLLABORABLE.includes(p.status)) throw conflict("Questa proposta non cerca collaboratori.");
  if (ctx.db.memberships.some((m) => m.proposalId === p.id && m.userId === ctx.actor.id && m.status !== "ritirata"))
    throw conflict("Hai già manifestato interesse per questa proposta.");
  const a = oneOf(area, p.collaboratorSkills.length ? p.collaboratorSkills : COLLAB_AREAS, "area");
  const av = oneOf(availability, AVAILABILITY, "availability");
  rateLimit(ctx, "collab.request");
  ctx.db.memberships.push({ id: newId("m"), proposalId: p.id, userId: ctx.actor.id, area: a, availability: av, status: "in_attesa", createdAt: iso(ctx), updatedAt: iso(ctx), demo: true });
  return proposalView(ctx, p);
}

export function withdrawCollaboration(ctx: Ctx, membershipId: string) {
  const m = byId(ctx.db.memberships, membershipId);
  if (m.userId !== ctx.actor.id) throw forbidden();
  m.status = "ritirata";
  m.updatedAt = iso(ctx);
  const initiativeIds = ctx.db.initiatives.filter((i) => i.proposalId === m.proposalId).map((i) => i.id);
  for (const t of ctx.db.tasks)
    if (initiativeIds.includes(t.initiativeId) && t.assigneeId === ctx.actor.id && t.status === "assegnata") Object.assign(t, { status: "da_fare", assigneeId: null });
}

function requireCollabManager(ctx: Ctx, p: Proposal) {
  const ok = ctx.actor.role === "admin"
    || (can(ctx.actor.role, "initiative.manage") && p.referentId === ctx.actor.id)
    || (isModerator(ctx.actor.role) && !p.referentId);
  if (!ok) throw forbidden();
}

/** Visibile solo a chi gestisce la collaborazione: pseudonimo, ambito e disponibilità. */
export function listCollaborations(ctx: Ctx, proposalId: string) {
  const p = byId(ctx.db.proposals, proposalId);
  requireCollabManager(ctx, p);
  return ctx.db.memberships.filter((m) => m.proposalId === p.id && m.status !== "ritirata").map((m) => ({
    id: m.id, alias: ctx.db.profiles.find((x) => x.id === m.userId)?.alias ?? "Account rimosso", area: m.area, availability: m.availability, status: m.status,
  }));
}

export function reviewCollaboration(ctx: Ctx, membershipId: string, accept: boolean) {
  const m = byId(ctx.db.memberships, membershipId);
  requireCollabManager(ctx, byId(ctx.db.proposals, m.proposalId));
  if (m.status === "ritirata") throw conflict("La richiesta è stata ritirata.");
  m.status = accept ? "accettata" : "rifiutata";
  m.updatedAt = iso(ctx);
  audit(ctx, accept ? "collaborazione.accettata" : "collaborazione.rifiutata", "membership", m.id);
}
