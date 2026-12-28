import { conflict, forbidden, invalid, notFound } from "../domain/errors";
import { validateStoredImage } from "../domain/images";
import { findSimilar } from "../domain/similarity";
import type { Report, Visibility } from "../domain/types";
import { cleanText, oneOf, REPORT_RULES, validateClassification, validateTexts } from "../domain/validation";
import { byId, history, iso, newId, rateLimit, requireNotSuspended, requirePermission, audit, type Ctx } from "./context";
import { canSeeReport, isPublicReport, reportView } from "./views";

export interface ReportInput {
  title: string;
  description: string;
  category: string;
  sede: string;
  topic: string;
  visibility: Visibility;
  /** data URL già ricodificata dal client (senza metadati) */
  image?: string | null;
}

const norm = (s: string) => s.toLowerCase().replace(/\W+/g, "");

export function createReport(ctx: Ctx, input: ReportInput) {
  requirePermission(ctx, "report.create");
  requireNotSuspended(ctx);
  const visibility = oneOf(input.visibility, ["standard", "riservata"] as const, "visibility");
  const { values, flags } = validateTexts({ title: input.title, description: input.description }, REPORT_RULES, visibility);
  const cls = validateClassification(input);
  const monthAgo = ctx.now - 30 * 86_400_000;
  if (ctx.db.reports.some((r) => r.authorId === ctx.actor.id && r.status !== "ritirata" && norm(r.title) === norm(values.title) && Date.parse(r.createdAt) > monthAgo))
    throw conflict("Hai già inviato una segnalazione con questo titolo. La trovi in “Le mie attività”.");
  const image = input.image ? validateStoredImage(input.image) : null;
  rateLimit(ctx, "report.create");

  const id = newId("r");
  const imageId = image ? newId("img") : null;
  if (image) ctx.db.reportImages.push({ id: imageId!, reportId: id, ownerId: ctx.actor.id, mime: image.mime, dataUrl: image.dataUrl, createdAt: iso(ctx) });
  const report: Report = {
    id, authorId: ctx.actor.id, ...values, ...cls, visibility,
    status: "in_revisione", groupId: null, imageId, imageApproved: false, flags, moderationNote: null,
    createdAt: iso(ctx), updatedAt: iso(ctx), demo: true,
  };
  ctx.db.reports.push(report);
  history(ctx, "report", id, null, "in_revisione", "Segnalazione inviata alla moderazione.");
  return reportView(ctx, report);
}

export interface Filters { category?: string; sede?: string; status?: string; topic?: string; text?: string }

export function matches(item: { category: string; sede: string; status?: string; topic: string }, haystack: string, f: Filters = {}): boolean {
  if (f.category && item.category !== f.category) return false;
  if (f.sede && item.sede !== f.sede) return false;
  if (f.status && item.status !== f.status) return false;
  if (f.topic && item.topic !== f.topic) return false;
  const q = cleanText(f.text ?? "").toLowerCase();
  return !q || haystack.toLowerCase().includes(q);
}

const newest = <T extends { createdAt: string }>(a: T, b: T) => b.createdAt.localeCompare(a.createdAt);

export function listPublicReports(ctx: Ctx, f?: Filters) {
  return ctx.db.reports.filter((r) => isPublicReport(r) && matches(r, `${r.title} ${r.description}`, f)).sort(newest).map((r) => reportView(ctx, r));
}

export function myReports(ctx: Ctx) {
  return ctx.db.reports.filter((r) => r.authorId === ctx.actor.id).sort(newest).map((r) => reportView(ctx, r));
}

export function getReport(ctx: Ctx, id: string) {
  const r = byId(ctx.db.reports, id);
  // Stesso errore per "non esiste" e "non puoi vederla": non si rivela l'esistenza.
  if (!canSeeReport(ctx, r)) throw notFound();
  if (r.visibility === "riservata" && r.authorId !== ctx.actor.id) audit(ctx, "riservata.lettura", "report", r.id);
  return reportView(ctx, r);
}

export function similarToDraft(ctx: Ctx, draft: { title: string; description: string; category: string; sede: string; topic: string }) {
  const cls = validateClassification(draft);
  const target = { id: "bozza", title: cleanText(draft.title), description: cleanText(draft.description), ...cls };
  if (target.title.length + target.description.length < 20) return [];
  return findSimilar(target, ctx.db.reports.filter(isPublicReport), 3).map(({ item, match }) => ({ report: reportView(ctx, item), shared: match.shared }));
}

export function withdrawReport(ctx: Ctx, id: string) {
  const r = byId(ctx.db.reports, id);
  if (r.authorId !== ctx.actor.id) throw forbidden();
  if (r.status === "ritirata") throw invalid("La segnalazione è già ritirata.");
  history(ctx, "report", r.id, r.status, "ritirata", "Ritirata da chi l'ha inviata.");
  ctx.db.reportImages = ctx.db.reportImages.filter((i) => i.id !== r.imageId);
  Object.assign(r, { status: "ritirata", groupId: null, imageId: null, imageApproved: false, updatedAt: iso(ctx) });
}
