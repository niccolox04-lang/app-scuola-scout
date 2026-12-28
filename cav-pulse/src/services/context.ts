/** Contesto di una singola operazione "lato server": chi la compie, su quali dati, quando. */
import { CONFIG, LIMITS } from "../config";
import { AppError, forbidden, notFound } from "../domain/errors";
import { can, type Permission } from "../domain/permissions";
import type { Database, ModerationAction, Profile, StatusChange } from "../domain/types";

export interface Ctx {
  db: Database;
  actor: Profile;
  now: number;
}

export const iso = (ctx: Ctx) => new Date(ctx.now).toISOString();
export const newId = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;

export function requirePermission(ctx: Ctx, p: Permission): void {
  if (!can(ctx.actor.role, p)) throw forbidden();
}

/** Blocca gli account sospesi per tutte le operazioni di partecipazione. */
export function requireNotSuspended(ctx: Ctx): void {
  const until = ctx.actor.suspendedUntil;
  if (until && Date.parse(until) > ctx.now)
    throw forbidden(`Il tuo account è sospeso dalla partecipazione fino al ${new Date(until).toLocaleDateString("it-IT")}.`);
}

export function rateLimit(ctx: Ctx, action: keyof typeof LIMITS): void {
  const { max, windowMs } = LIMITS[action];
  const keep = ctx.now - CONFIG.retentionDays.rateEvents * 86_400_000;
  ctx.db.rateEvents = ctx.db.rateEvents.filter((e) => e.at > keep);
  const used = ctx.db.rateEvents.filter((e) => e.userId === ctx.actor.id && e.action === action && e.at > ctx.now - windowMs).length;
  if (used >= max) throw new AppError("rate_limited", "Hai raggiunto il limite per questa operazione. Riprova più tardi.");
  ctx.db.rateEvents.push({ id: newId("rate"), userId: ctx.actor.id, action: String(action), at: ctx.now });
}

export function audit(ctx: Ctx, action: string, targetType: string, targetId: string, detail = ""): void {
  ctx.db.auditLogs.push({ id: newId("log"), actorId: ctx.actor.id, actorRole: ctx.actor.role, action, targetType, targetId, detail, createdAt: iso(ctx) });
}

export function moderationAction(ctx: Ctx, targetType: ModerationAction["targetType"], targetId: string, action: string, reason: string): void {
  ctx.db.moderationActions.push({ id: newId("mod"), actorId: ctx.actor.id, targetType, targetId, action, reason, createdAt: iso(ctx) });
  audit(ctx, `moderazione.${action}`, targetType, targetId, reason);
}

export function history(ctx: Ctx, targetType: StatusChange["targetType"], targetId: string, from: string | null, to: string, reason: string): void {
  ctx.db.statusHistory.push({ id: newId("h"), targetType, targetId, from, to, actorId: ctx.actor.id, actorRole: ctx.actor.role, reason, createdAt: iso(ctx), demo: true });
}

export function byId<T extends { id: string }>(list: T[], id: string): T {
  const found = list.find((x) => x.id === id);
  if (!found) throw notFound();
  return found;
}
