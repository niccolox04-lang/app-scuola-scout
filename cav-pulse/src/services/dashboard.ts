import { listInitiatives, listUpdates } from "./initiatives";
import { listGroups } from "./moderation";
import { listProposals } from "./proposals";
import { listPublicReports, type Filters } from "./reports";
import type { Ctx } from "./context";
import type { GroupView, InitiativeView, ProposalView, ReportView, UpdateView } from "./views";

/** Panoramica costruita SOLO da elenchi già letti (dati reali del provider): la stessa funzione serve il provider locale e quello remoto. */
export function buildDashboard(d: { groups: GroupView[]; proposals: ProposalView[]; initiatives: InitiativeView[]; reports: ReportView[]; updates: UpdateView[] }) {
  const { groups, proposals, initiatives } = d;
  const open = proposals.filter((p) => !["realizzata", "non_realizzabile", "archiviata"].includes(p.status));
  return {
    emerging: groups.filter((g) => g.status === "aperto" || g.status === "in_proposta").slice(0, 4),
    unlinkedReports: d.reports.filter((r) => !r.groupId).slice(0, 4),
    topProposals: open.filter((p) => p.status === "raccolta_sostegno" || p.status === "attesa_valutazione").slice(0, 4),
    needCollaborators: proposals.filter((p) => p.canCollaborate || (p.wantsCollaborators && !p.mine && ["raccolta_sostegno", "approvata", "in_realizzazione"].includes(p.status))).slice(0, 3),
    initiatives: initiatives.filter((i) => i.stage !== "conclusa").slice(0, 4),
    updates: d.updates.slice(0, 4),
    pipeline: (["raccolta_sostegno", "attesa_valutazione", "trasferita_referente", "in_valutazione", "approvata", "in_realizzazione", "realizzata"] as const)
      .map((s) => ({ status: s, count: proposals.filter((p) => p.status === s).length })),
    totals: { problems: groups.length, proposals: proposals.length, initiatives: initiatives.length, results: proposals.filter((p) => p.status === "realizzata").length },
  };
}

export function dashboard(ctx: Ctx, f: Filters = {}) {
  return buildDashboard({ groups: listGroups(ctx, f), proposals: listProposals(ctx, f), initiatives: listInitiatives(ctx, f), reports: listPublicReports(ctx, f), updates: listUpdates(ctx) });
}
