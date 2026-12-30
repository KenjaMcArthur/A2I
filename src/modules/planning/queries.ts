import { db } from "@/lib/db";
import { workstreamName, WORKSTREAMS } from "@/modules/assessment/library";
import { requireAcquisitionAccess } from "@/security/access";
import { dayToDate, endDay, scheduleConflicts } from "./dependencies";
import { MANDATE_LIBRARY, PHASES, RULES, TOM_APPROACHES } from "./library";

/**
 * Everything the Integration pages need for one acquisition. Any member can read it.
 * Dates are calculated here from the completion date; they are never stored on activities.
 */
export async function getIntegration(actorId: string, acquisitionId: string) {
  const membership = await requireAcquisitionAccess(actorId, acquisitionId);
  const completion = membership.acquisition.expectedCompletion;
  const [mandate, tom, activities, edges] = await Promise.all([
    db.mandateItem.findMany({ where: { acquisitionId, status: { not: "SUPERSEDED" } }, orderBy: [{ kind: "asc" }, { createdAt: "asc" }] }),
    db.tomDecision.findMany({ where: { acquisitionId, status: { not: "SUPERSEDED" } }, orderBy: { createdAt: "desc" } }),
    db.activity.findMany({ where: { acquisitionId, removed: false }, include: { owner: { select: { name: true } } }, orderBy: [{ startDay: "asc" }, { ref: "asc" }] }),
    db.activityDependency.findMany({
      where: { dependent: { acquisitionId, removed: false }, prerequisite: { removed: false } },
      select: { id: true, dependentId: true, prerequisiteId: true },
    }),
  ]);

  const refOf = new Map(activities.map((a) => [a.id, a.ref]));
  const conflicts = scheduleConflicts(activities, edges);
  const date = (day: number) => (completion ? dayToDate(completion, day) : null);
  const ruleOf = new Map(RULES.map((r) => [r.key, r]));

  const plan = activities.map((a) => ({
    ...a,
    workstreamName: workstreamName(a.workstream),
    endDay: endDay(a),
    startDate: date(a.startDay),
    endDate: date(endDay(a)),
    ruleWhen: a.ruleKey ? (ruleOf.get(a.ruleKey)?.when ?? null) : null,
    prerequisites: edges.filter((e) => e.dependentId === a.id).map((e) => ({ dependencyId: e.id, id: e.prerequisiteId, ref: refOf.get(e.prerequisiteId)! })),
    conflicts: conflicts.filter((c) => c.dependentId === a.id).map((c) => ({ ...c, prerequisiteRef: refOf.get(c.prerequisiteId)! })),
  }));

  // One operating model row per function: the approved decision and any proposal waiting for the Portfolio Director.
  const tomRows = WORKSTREAMS.map((w) => ({
    workstream: w.key,
    name: w.name,
    approved: tom.find((t) => t.workstream === w.key && t.status === "APPROVED") ?? null,
    proposed: tom.find((t) => t.workstream === w.key && t.status === "PROPOSED") ?? null,
  }));

  const usedLibraryKeys = new Set(mandate.filter((m) => m.status !== "REJECTED").map((m) => m.libraryKey));

  return {
    role: membership.role,
    completion,
    phases: PHASES,
    mandate: mandate.map((m) => ({ ...m, workstreamName: workstreamName(m.workstream) })),
    mandateLibrary: MANDATE_LIBRARY.filter((m) => !usedLibraryKeys.has(m.key)).map((m) => ({ ...m, workstreamName: workstreamName(m.workstream) })),
    tomRows,
    tomApproaches: TOM_APPROACHES,
    plan,
    conflicts: conflicts.length,
    flagged: plan.filter((a) => a.sourceNoLongerApplies).length,
    summary: {
      activities: plan.length,
      mandatory: plan.filter((a) => a.mandatory).length,
      critical: plan.filter((a) => a.priority === "CRITICAL").length,
      generated: plan.filter((a) => a.origin === "GENERATED").length,
      manual: plan.filter((a) => a.origin === "MANUAL").length,
      mandateApproved: mandate.filter((m) => m.status === "APPROVED").length,
      mandateWaiting: mandate.filter((m) => m.status === "PROPOSED").length,
      tomApproved: tomRows.filter((t) => t.approved).length,
      tomWaiting: tomRows.filter((t) => t.proposed).length,
    },
  };
}

export type IntegrationView = Awaited<ReturnType<typeof getIntegration>>;
