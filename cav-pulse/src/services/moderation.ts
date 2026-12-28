import { conflict, forbidden, invalid, notFound } from "../domain/errors";
import { isModerator } from "../domain/permissions";
import { FLAG_REASONS, type FlagReason, type ReportStatus, type Role } from "../domain/types";
import { oneOf, validateReason, validateTexts } from "../domain/validation";
import { audit, byId, history, iso, moderationAction, newId, rateLimit, requireNotSuspended, requirePermission, type Ctx } from "./context";
import { isPublicProposal, isPublicReport, proposalView, reportView } from "./views";
import { suggestClusters } from "../domain/similarity";
import type { Category, GroupStatus, ReportGroup, Sede } from "../domain/types";
import { validateClassification } from "../domain/validation";
import { groupView } from "./views";

export type ReportDecision = "approva" | "respingi" | "nascondi" | "presa_in_carico" | "risolta" | "ripristina";

export function moderateReport(ctx: Ctx, id: string, decision: ReportDecision, reason: string, approveImage = false) {
  requirePermission(ctx, "moderation.review");
  const r = byId(ctx.db.reports, id);
  const why = validateReason(reason);
  const reserved = r.visibility === "riservata";
  const next: Record<ReportDecision, ReportStatus> = {
    approva: reserved ? "presa_in_carico" : "pubblicata", respingi: "respinta", nascondi: "nascosta",
    presa_in_carico: "presa_in_carico", risolta: "risolta", ripristina: reserved ? "presa_in_carico" : "pubblicata",
  };
  const allowed: Record<ReportDecision, ReportStatus[]> = {
    approva: ["in_revisione"], respingi: ["in_revisione", "pubblicata"], nascondi: ["in_revisione", "pubblicata", "presa_in_carico", "risolta"],
    presa_in_carico: ["pubblicata", "in_revisione"], risolta: ["presa_in_carico", "pubblicata"], ripristina: ["nascosta", "respinta"],
  };
  if (!allowed[decision].includes(r.status)) throw conflict("Questa decisione non è possibile nello stato attuale.");
  if (r.status === "ritirata") throw conflict("La segnalazione è stata ritirata.");
  history(ctx, "report", r.id, r.status, next[decision], why);
  moderationAction(ctx, "report", r.id, decision, why);
  r.status = next[decision];
  r.imageApproved = decision === "approva" && !reserved ? approveImage : (decision === "nascondi" || decision === "respingi") ? false : r.imageApproved;
  r.moderationNote = decision === "respingi" || decision === "nascondi" ? why : r.moderationNote;
  if (decision === "nascondi" || decision === "respingi") r.groupId = null;
  r.updatedAt = iso(ctx);
  return reportView(ctx, r);
}

export function moderateProposal(ctx: Ctx, id: string, decision: "approva" | "respingi" | "nascondi", reason: string) {
  requirePermission(ctx, "moderation.review");
  const p = byId(ctx.db.proposals, id);
  const why = validateReason(reason);
  if (p.moderation === "non_inviata") throw notFound();
  if (decision === "approva" && p.moderation !== "in_revisione") throw conflict("Solo le proposte in revisione possono essere approvate.");
  moderationAction(ctx, "proposal", p.id, decision, why);
  if (decision === "approva") p.moderation = "approvata";
  else if (decision === "respingi") {
    history(ctx, "proposal", p.id, p.status, "bozza", why);
    Object.assign(p, { moderation: "respinta", moderationNote: why, status: "bozza" });
  } else p.moderation = "nascosta";
  p.updatedAt = iso(ctx);
  return proposalView(ctx, p);
}

export function moderationQueue(ctx: Ctx) {
  requirePermission(ctx, "moderation.review");
  return {
    reports: ctx.db.reports.filter((r) => r.status === "in_revisione").sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map((r) => reportView(ctx, r)),
    proposals: ctx.db.proposals.filter((p) => p.moderation === "in_revisione").sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map((p) => proposalView(ctx, p)),
    reservedOpen: ctx.db.reports.filter((r) => r.visibility === "riservata" && r.status === "presa_in_carico").map((r) => reportView(ctx, r)),
  };
}

/** Elenco completo per chi modera: include contenuti nascosti e riservati (senza identità). */
export function staffReports(ctx: Ctx) {
  requirePermission(ctx, "moderation.review");
  return ctx.db.reports.filter((r) => r.status !== "ritirata").sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((r) => reportView(ctx, r));
}

export function staffProposals(ctx: Ctx) {
  if (!(isModerator(ctx.actor.role) || ctx.actor.role === "referente")) throw forbidden();
  return ctx.db.proposals
    .filter((p) => p.moderation !== "non_inviata" && (ctx.actor.role !== "referente" || p.referentId === ctx.actor.id))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map((p) => proposalView(ctx, p));
}

export function listReferents(ctx: Ctx) {
  requirePermission(ctx, "proposal.assign");
  return ctx.db.profiles.filter((p) => p.role === "referente" && p.active).map((p) => ({ id: p.id, alias: p.alias }));
}

/* ---------- Segnalazioni abusive ---------- */

export function flagContent(ctx: Ctx, targetType: "report" | "proposal", targetId: string, reason: FlagReason) {
  requirePermission(ctx, "content.flag");
  requireNotSuspended(ctx);
  oneOf(reason, FLAG_REASONS, "reason");
  const visible = targetType === "report"
    ? (() => { const r = byId(ctx.db.reports, targetId); return isPublicReport(r); })()
    : (() => { const p = byId(ctx.db.proposals, targetId); return isPublicProposal(p); })();
  if (!visible) throw notFound();
  if (ctx.db.abuseFlags.some((f) => f.targetId === targetId && f.reporterId === ctx.actor.id && f.status === "aperta")) throw conflict("Hai già segnalato questo contenuto.");
  rateLimit(ctx, "flag.create");
  ctx.db.abuseFlags.push({ id: newId("f"), targetType, targetId, reporterId: ctx.actor.id, reason, status: "aperta", resolvedBy: null, resolutionNote: null, createdAt: iso(ctx), updatedAt: iso(ctx) });
}

export function listFlags(ctx: Ctx) {
  requirePermission(ctx, "flags.resolve");
  return ctx.db.abuseFlags.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((f) => {
    const t = f.targetType === "report" ? ctx.db.reports.find((r) => r.id === f.targetId) : ctx.db.proposals.find((p) => p.id === f.targetId);
    return { id: f.id, targetType: f.targetType, targetId: f.targetId, targetTitle: t?.title ?? "(rimosso)", reason: f.reason, status: f.status, resolutionNote: f.resolutionNote, date: f.createdAt.slice(0, 10) };
  });
}

export function resolveFlag(ctx: Ctx, flagId: string, accept: boolean, reason: string, hideContent = false) {
  requirePermission(ctx, "flags.resolve");
  const f = byId(ctx.db.abuseFlags, flagId);
  if (f.status !== "aperta") throw conflict("Segnalazione già gestita.");
  const why = validateReason(reason);
  Object.assign(f, { status: accept ? "accolta" : "respinta", resolvedBy: ctx.actor.id, resolutionNote: why, updatedAt: iso(ctx) });
  moderationAction(ctx, "flag", f.id, accept ? "accolta" : "respinta", why);
  if (accept && hideContent) {
    if (f.targetType === "report") moderateReport(ctx, f.targetId, "nascondi", why);
    else moderateProposal(ctx, f.targetId, "nascondi", why);
  }
}

/** Sospende chi ha scritto un contenuto SENZA mostrare chi sia: l'identità resta nascosta anche a chi modera. */
export function suspendAuthorOf(ctx: Ctx, targetType: "report" | "proposal", targetId: string, days: number, reason: string) {
  requirePermission(ctx, "moderation.review");
  const why = validateReason(reason);
  if (!Number.isInteger(days) || days < 1 || days > 90) throw invalid("La sospensione dura da 1 a 90 giorni.");
  const t = targetType === "report" ? byId(ctx.db.reports, targetId) : byId(ctx.db.proposals, targetId);
  const author = ctx.db.profiles.find((p) => p.id === t.authorId);
  if (!author || author.role !== "studente") throw conflict("Operazione non disponibile.");
  author.suspendedUntil = new Date(ctx.now + days * 86_400_000).toISOString();
  moderationAction(ctx, targetType, targetId, "sospensione_autore", `${days} giorni. ${why}`);
}

/* ---------- Aggregazione ---------- */

export function groupSuggestions(ctx: Ctx) {
  requirePermission(ctx, "reports.group");
  const pool = ctx.db.reports.filter((r) => r.groupId === null && (isPublicReport(r) || (r.visibility === "riservata" && r.status === "presa_in_carico")));
  return suggestClusters(pool.map((r) => ({ ...r }))).map(({ seed, members }) => ({
    reports: [seed, ...members.map((m) => m.item)].map((r) => reportView(ctx, r)),
    shared: members[0].match.shared,
    warnings: [...new Set(members.flatMap((m) => m.match.warnings))],
    score: Math.round(Math.min(...members.map((m) => m.match.score)) * 100),
  }));
}

export function createGroup(ctx: Ctx, input: { title: string; summary: string; category: string; sede: string; topic: string }, reportIds: string[]) {
  requirePermission(ctx, "reports.group");
  const { values } = validateTexts({ title: input.title, summary: input.summary }, { title: { label: "Titolo", min: 8, max: 90 }, summary: { label: "Sintesi", min: 30, max: 600, multiline: true } });
  const cls = validateClassification(input);
  const ids = [...new Set(reportIds)];
  if (ids.length < 2) throw invalid("Un problema aggregato richiede almeno due segnalazioni.");
  const reports = ids.map((id) => byId(ctx.db.reports, id));
  if (reports.some((r) => r.groupId || r.status === "ritirata" || r.status === "nascosta" || r.status === "respinta")) throw conflict("Alcune segnalazioni non sono disponibili per il raggruppamento.");
  const g: ReportGroup = { id: newId("g"), ...values, ...cls, category: cls.category as Category, sede: cls.sede as Sede, status: "aperto" as GroupStatus, createdBy: ctx.actor.id, createdAt: iso(ctx), updatedAt: iso(ctx), demo: true };
  ctx.db.reportGroups.push(g);
  reports.forEach((r) => (r.groupId = g.id));
  moderationAction(ctx, "group", g.id, "gruppo_creato", `${ids.length} segnalazioni`);
  return groupView(ctx, g);
}

export function addToGroup(ctx: Ctx, groupId: string, reportId: string) {
  requirePermission(ctx, "reports.group");
  const g = byId(ctx.db.reportGroups, groupId);
  const r = byId(ctx.db.reports, reportId);
  if (r.groupId || ["ritirata", "nascosta", "respinta"].includes(r.status)) throw conflict("Segnalazione non disponibile.");
  r.groupId = g.id;
  g.updatedAt = iso(ctx);
  moderationAction(ctx, "group", g.id, "segnalazione_aggiunta", r.id);
}

/** L'originale non viene mai cancellata: si toglie soltanto il collegamento. */
export function removeFromGroup(ctx: Ctx, reportId: string, reason: string) {
  requirePermission(ctx, "reports.group");
  const r = byId(ctx.db.reports, reportId);
  if (!r.groupId) throw conflict("La segnalazione non fa parte di un gruppo.");
  const why = validateReason(reason);
  const gid = r.groupId;
  r.groupId = null;
  moderationAction(ctx, "group", gid, "segnalazione_rimossa", `${r.id}: ${why}`);
}

export function listGroups(ctx: Ctx, f?: { category?: string; sede?: string; status?: string; topic?: string; text?: string }) {
  const q = (f?.text ?? "").toLowerCase();
  return ctx.db.reportGroups
    .filter((g) => (!f?.category || g.category === f.category) && (!f?.sede || g.sede === f.sede) && (!f?.status || g.status === f.status) && (!f?.topic || g.topic === f.topic)
      && (!q || `${g.title} ${g.summary}`.toLowerCase().includes(q)))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map((g) => groupView(ctx, g));
}

export function getGroup(ctx: Ctx, id: string) {
  return groupView(ctx, byId(ctx.db.reportGroups, id));
}

/* ---------- Utenti e ruoli ---------- */

export function listUsers(ctx: Ctx) {
  requirePermission(ctx, "users.manage");
  return ctx.db.profiles.map((p) => ({ id: p.id, alias: p.alias, role: p.role, sede: p.sede, active: p.active, suspendedUntil: p.suspendedUntil, demo: p.demo }));
}

export function setRole(ctx: Ctx, userId: string, role: Role, reason: string) {
  requirePermission(ctx, "users.manage");
  const why = validateReason(reason);
  const u = byId(ctx.db.profiles, userId);
  oneOf(role, ["studente", "moderatore", "referente", "admin"] as const, "role");
  if (u.id === ctx.actor.id) throw forbidden("Non puoi cambiare il tuo stesso ruolo.");
  if (u.role === "admin" && ctx.db.profiles.filter((p) => p.role === "admin" && p.active).length <= 1) throw conflict("Deve restare almeno un amministratore.");
  moderationAction(ctx, "profile", u.id, `ruolo_${u.role}_a_${role}`, why);
  u.role = role;
}

export function setActive(ctx: Ctx, userId: string, active: boolean, reason: string) {
  requirePermission(ctx, "users.manage");
  const why = validateReason(reason);
  const u = byId(ctx.db.profiles, userId);
  if (u.id === ctx.actor.id) throw forbidden("Non puoi disattivare il tuo account.");
  u.active = active;
  moderationAction(ctx, "profile", u.id, active ? "riattivato" : "disattivato", why);
}

export function listAudit(ctx: Ctx) {
  requirePermission(ctx, "audit.read");
  return [...ctx.db.auditLogs].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 300)
    .map((a) => ({ id: a.id, actorAlias: ctx.db.profiles.find((p) => p.id === a.actorId)?.alias ?? "—", actorRole: a.actorRole, action: a.action, targetType: a.targetType, targetId: a.targetId, detail: a.detail, at: a.createdAt }));
}

export { audit };
