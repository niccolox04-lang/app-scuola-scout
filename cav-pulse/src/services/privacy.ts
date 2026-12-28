import { CONFIG } from "../config";
import { forbidden } from "../domain/errors";
import { audit, iso, type Ctx } from "./context";

/** Esportazione dei dati personali dell'utente (diritto di accesso e portabilità). */
export function exportMyData(ctx: Ctx) {
  const me = ctx.actor.id;
  const { db } = ctx;
  return {
    nota: "Esportazione di dati DIMOSTRATIVI generata da CAV-Pulse in ambiente locale.",
    generatoIl: iso(ctx),
    profilo: db.profiles.find((p) => p.id === me),
    segnalazioni: db.reports.filter((r) => r.authorId === me),
    proposte: db.proposals.filter((p) => p.authorId === me),
    sostegni: db.supports.filter((s) => s.userId === me).map((s) => ({ proposta: s.proposalId, data: s.createdAt })),
    collaborazioni: db.memberships.filter((m) => m.userId === me),
    segnalazioniAbusi: db.abuseFlags.filter((f) => f.reporterId === me).map((f) => ({ id: f.id, motivo: f.reason, stato: f.status })),
  };
}

/** Cancellazione: i contenuti già pubblici perdono l'autore, il resto viene eliminato. */
export function deleteMyAccount(ctx: Ctx) {
  if (ctx.actor.role !== "studente") throw forbidden("Gli account del personale si chiudono tramite l'amministrazione.");
  const me = ctx.actor.id;
  const db = ctx.db;
  db.supports = db.supports.filter((s) => s.userId !== me);
  db.memberships = db.memberships.filter((m) => m.userId !== me);
  db.tasks.forEach((t) => { if (t.assigneeId === me) Object.assign(t, { assigneeId: null, status: t.status === "assegnata" ? "da_fare" : t.status }); });
  db.abuseFlags.forEach((f) => { if (f.reporterId === me) f.reporterId = "rimosso"; });
  db.reportImages = db.reportImages.filter((i) => i.ownerId !== me);
  db.reports = db.reports.filter((r) => !(r.authorId === me && (r.visibility === "riservata" || r.status === "in_revisione")));
  db.reports.forEach((r) => { if (r.authorId === me) { r.authorId = "rimosso"; r.imageId = null; } });
  db.proposals = db.proposals.filter((p) => !(p.authorId === me && (p.status === "bozza" || p.moderation !== "approvata")));
  db.proposals.forEach((p) => { if (p.authorId === me) p.authorId = "rimosso"; });
  const profile = db.profiles.find((p) => p.id === me)!;
  Object.assign(profile, { alias: "Account rimosso", active: false });
  audit(ctx, "account.cancellazione", "profile", me);
}

/** Conservazione limitata: tempi provvisori in config, da confermare. */
export function runRetention(db: import("../domain/types").Database, now: number) {
  const cut = now - CONFIG.retentionDays.rejectedOrWithdrawn * 86_400_000;
  const gone = new Set(db.reports.filter((r) => ["ritirata", "respinta"].includes(r.status) && Date.parse(r.updatedAt) < cut).map((r) => r.id));
  if (!gone.size) return 0;
  db.reports = db.reports.filter((r) => !gone.has(r.id));
  db.reportImages = db.reportImages.filter((i) => !gone.has(i.reportId));
  return gone.size;
}
