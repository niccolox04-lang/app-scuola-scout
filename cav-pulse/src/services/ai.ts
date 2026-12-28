import { runAi, validateAiOutput, type AiProvider } from "../ai/ai";
import { validateTexts } from "../domain/validation";
import { forbidden } from "../domain/errors";
import { isPublicReport, reportView } from "./views";
import { byId, rateLimit, requireNotSuspended, type Ctx } from "./context";
import { cleanText } from "../domain/validation";
import type { Category } from "../domain/types";

/** Il provider remoto non è configurato in questa fase: tutto passa dal fallback locale. */
let remote: AiProvider | null = null;
export const setRemoteProvider = (p: AiProvider | null) => { remote = p; };

export async function aiRephrase(ctx: Ctx, text: string) {
  requireNotSuspended(ctx);
  const t = validateTexts({ text }, { text: { label: "Testo", min: 10, max: 1500, multiline: true } }).values.text;
  rateLimit(ctx, "ai.use");
  return runAi({ remote, allowExternal: true, call: (p) => p.rephrase(t), check: (v) => validateAiOutput(v) });
}

export async function aiSummarizeGroup(ctx: Ctx, groupId: string) {
  requireNotSuspended(ctx);
  const g = byId(ctx.db.reportGroups, groupId);
  // Solo testi pubblici: le segnalazioni riservate non vengono mai elaborate.
  const texts = ctx.db.reports.filter((r) => r.groupId === g.id && isPublicReport(r)).map((r) => `${r.title}. ${r.description}`);
  rateLimit(ctx, "ai.use");
  return runAi({ remote, allowExternal: true, call: (p) => p.summarize(texts), check: (v) => validateAiOutput(v) });
}

export async function aiProposalDraft(ctx: Ctx, reportId: string) {
  requireNotSuspended(ctx);
  const r = byId(ctx.db.reports, reportId);
  if (r.visibility === "riservata") throw forbidden("Le segnalazioni riservate non vengono elaborate dall'assistente.");
  if (!isPublicReport(r) && r.authorId !== ctx.actor.id) throw forbidden();
  reportView(ctx, r);
  rateLimit(ctx, "ai.use");
  return runAi({ remote, allowExternal: true, call: (p) => p.proposalDraft({ title: cleanText(r.title), description: cleanText(r.description), category: r.category as Category }) });
}

export async function aiSuggestSolutions(ctx: Ctx, groupId: string) {
  requireNotSuspended(ctx);
  const g = byId(ctx.db.reportGroups, groupId);
  const texts = ctx.db.reports.filter((r) => r.groupId === g.id && isPublicReport(r)).map((r) => `${r.title}. ${r.description}`);
  rateLimit(ctx, "ai.use");
  return runAi({ remote, allowExternal: true, call: (p) => p.suggestSolutions({ category: g.category as Category, topic: g.topic, texts }), check: (v) => { v.forEach((x) => validateAiOutput(x)); return v; } });
}
