import { conflict, forbidden, notFound } from "../domain/errors";
import { STAGE_LABEL } from "../domain/labels";
import type { Initiative, InitiativeStage, Update } from "../domain/types";
import { oneOf, validateReason, validateTexts } from "../domain/validation";
import { audit, byId, history, iso, newId, requireNotSuspended, requirePermission, type Ctx } from "./context";
import { matches, type Filters } from "./reports";
import { canManageInitiative, initiativeView, isPublicProposal, updateView } from "./views";

const TITLE = { label: "Titolo", min: 5, max: 90 };

function visible(ctx: Ctx, i: Initiative) {
  const p = ctx.db.proposals.find((x) => x.id === i.proposalId);
  return !!p && (isPublicProposal(p) || canManageInitiative(ctx, i));
}

export function listInitiatives(ctx: Ctx, f?: Filters) {
  return ctx.db.initiatives.filter((i) => visible(ctx, i)).map((i) => initiativeView(ctx, i))
    .filter((v) => matches({ ...v, status: v.stage }, `${v.title} ${v.description}`, f))
    .sort((a, b) => b.date.localeCompare(a.date));
}

export function getInitiative(ctx: Ctx, id: string) {
  const i = byId(ctx.db.initiatives, id);
  if (!visible(ctx, i)) throw notFound();
  return initiativeView(ctx, i);
}

export function createInitiative(ctx: Ctx, proposalId: string, input: { title: string; description: string }) {
  requirePermission(ctx, "initiative.manage");
  const p = byId(ctx.db.proposals, proposalId);
  if (ctx.actor.role === "referente" && p.referentId !== ctx.actor.id) throw forbidden("Puoi avviare solo iniziative per le proposte assegnate a te.");
  if (!isPublicProposal(p) || !["approvata", "in_realizzazione"].includes(p.status)) throw conflict("Si può avviare un'iniziativa solo da una proposta approvata.");
  if (ctx.db.initiatives.some((i) => i.proposalId === p.id)) throw conflict("Esiste già un'iniziativa per questa proposta.");
  if (!p.referentId) throw conflict("Assegna prima un referente.");
  const { values } = validateTexts(input, { title: TITLE, description: { label: "Descrizione", min: 20, max: 800, multiline: true } });
  const i: Initiative = { id: newId("i"), proposalId: p.id, ...values, referentId: p.referentId, stage: "in_preparazione", outcome: null, createdAt: iso(ctx), updatedAt: iso(ctx), demo: true };
  ctx.db.initiatives.push(i);
  history(ctx, "initiative", i.id, null, "in_preparazione", "Iniziativa avviata.");
  audit(ctx, "iniziativa.creata", "initiative", i.id);
  return initiativeView(ctx, i);
}

function managed(ctx: Ctx, id: string) {
  requirePermission(ctx, "initiative.manage");
  const i = byId(ctx.db.initiatives, id);
  if (!canManageInitiative(ctx, i)) throw forbidden("Non sei il referente di questa iniziativa.");
  return i;
}

export function setStage(ctx: Ctx, id: string, stage: InitiativeStage, reason: string, outcome?: string) {
  const i = managed(ctx, id);
  oneOf(stage, Object.keys(STAGE_LABEL) as InitiativeStage[], "stage");
  if (i.stage === "conclusa") throw conflict("L'iniziativa è conclusa.");
  if (stage === i.stage) throw conflict("L'iniziativa è già in questa fase.");
  const p = byId(ctx.db.proposals, i.proposalId);
  if (stage === "in_corso" && p.status !== "in_realizzazione") throw conflict("Porta prima la proposta in “In realizzazione”.");
  const why = validateReason(reason);
  if (stage === "conclusa") i.outcome = validateTexts({ outcome }, { outcome: { label: "Esito", min: 20, max: 600, multiline: true } }).values.outcome;
  history(ctx, "initiative", i.id, i.stage, stage, why);
  audit(ctx, "iniziativa.fase", "initiative", i.id, `${i.stage} → ${stage}`);
  i.stage = stage;
  i.updatedAt = iso(ctx);
  return initiativeView(ctx, i);
}

export function addTask(ctx: Ctx, initiativeId: string, title: string) {
  const i = managed(ctx, initiativeId);
  if (i.stage === "conclusa") throw conflict("L'iniziativa è conclusa.");
  const { values } = validateTexts({ title }, { title: TITLE });
  ctx.db.tasks.push({ id: newId("t"), initiativeId: i.id, title: values.title, status: "da_fare", assigneeId: null, createdAt: iso(ctx), updatedAt: iso(ctx), demo: true });
  audit(ctx, "iniziativa.attivita", "initiative", i.id, values.title);
  return initiativeView(ctx, i);
}

export function taskAction(ctx: Ctx, taskId: string, action: "prendi" | "lascia" | "completa") {
  const t = byId(ctx.db.tasks, taskId);
  const i = byId(ctx.db.initiatives, t.initiativeId);
  const view = getInitiative(ctx, i.id);
  const manager = canManageInitiative(ctx, i);
  if (!manager) {
    if (!view.isMember) throw forbidden("Solo chi collabora all'iniziativa può occuparsi delle attività.");
    requireNotSuspended(ctx);
  }
  if (i.stage === "conclusa" || i.stage === "sospesa") throw conflict("L'iniziativa non è attiva.");
  if (action === "prendi") {
    if (manager || t.status !== "da_fare") throw conflict("Attività non disponibile.");
    Object.assign(t, { status: "assegnata", assigneeId: ctx.actor.id });
  } else {
    if (t.status !== "assegnata" || (!manager && t.assigneeId !== ctx.actor.id)) throw forbidden("Questa attività non è assegnata a te.");
    if (action === "lascia") Object.assign(t, { status: "da_fare", assigneeId: null });
    else t.status = "completata";
  }
  t.updatedAt = iso(ctx);
  return initiativeView(ctx, i);
}

export function postUpdate(ctx: Ctx, proposalId: string, input: { kind: string; title: string; body: string }) {
  requirePermission(ctx, "initiative.manage");
  const p = byId(ctx.db.proposals, proposalId);
  if (ctx.actor.role === "referente" && p.referentId !== ctx.actor.id) throw forbidden("Puoi pubblicare aggiornamenti solo sulle proposte assegnate a te.");
  if (!isPublicProposal(p)) throw conflict("La proposta non è pubblica.");
  const kind = oneOf(input.kind, ["aggiornamento", "risultato"] as const, "kind");
  if (kind === "risultato" && p.status !== "realizzata") throw conflict("Un risultato si può pubblicare solo per una proposta realizzata.");
  const { values } = validateTexts({ title: input.title, body: input.body }, { title: TITLE, body: { label: "Testo", min: 20, max: 800, multiline: true } });
  const u: Update = { id: newId("u"), proposalId: p.id, authorId: ctx.actor.id, authorRole: ctx.actor.role, kind, ...values, createdAt: iso(ctx), demo: true };
  ctx.db.updates.push(u);
  audit(ctx, "aggiornamento.pubblicato", "proposal", p.id, kind);
  return updateView(ctx, u);
}

export function listUpdates(ctx: Ctx, kind?: Update["kind"]) {
  return ctx.db.updates
    .filter((u) => (!kind || u.kind === kind) && ctx.db.proposals.some((p) => p.id === u.proposalId && isPublicProposal(p)))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((u) => updateView(ctx, u));
}
