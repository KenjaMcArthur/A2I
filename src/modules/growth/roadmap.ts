import { db } from "@/lib/db";
import { workstreamName } from "@/modules/assessment/library";
import { endDay, scheduleConflicts, wouldCreateCycle, type Edge } from "@/modules/planning/dependencies";
import { EDITOR_ROLES, requireAcquisitionAccess } from "@/security/access";
import { GrowthError } from "./errors";
import { checkTiming, defaultTiming, PHASE_LABEL, phaseOf } from "./timing";

/**
 * The six-month roadmap (FR-11): approved initiatives placed on Days 1 to 180, linked to the 100-day plan
 * activities (or other initiatives) they depend on. Loops are refused; an initiative that starts before its
 * prerequisite ends is allowed but flagged, as in the 100-day plan. Thesis coverage shows which approved
 * objectives are addressed by a plan activity or an approved initiative. No AI; every change is audited.
 */
async function audit(acquisitionId: string, actorId: string, action: string, entityId: string, before?: object, after?: object) {
  await db.auditEvent.create({ data: { acquisitionId, actorId, action, entityType: "Opportunity", entityId, before, after } });
}

async function loadRoadmap(acquisitionId: string) {
  const [opps, activities, deps] = await Promise.all([
    db.opportunity.findMany({ where: { acquisitionId, status: "APPROVED" }, include: { cases: { where: { scenario: "BASE" } } }, orderBy: { ref: "asc" } }),
    db.activity.findMany({ where: { acquisitionId, removed: false }, select: { id: true, ref: true, title: true, startDay: true, durationDays: true }, orderBy: { ref: "asc" } }),
    db.roadmapDependency.findMany({ where: { opportunity: { acquisitionId } }, orderBy: { createdAt: "asc" } }),
  ]);
  const items = opps.map((o) => {
    const fallback = defaultTiming(o.cases[0]?.implementationMonths ?? 1);
    const startDay = o.roadmapStartDay ?? fallback.startDay;
    const days = o.roadmapDays ?? fallback.days;
    const end = endDay({ id: o.id, startDay, durationDays: days });
    return { id: o.id, ref: o.ref, title: o.title, workstream: o.workstream, workstreamName: workstreamName(o.workstream), startDay, days, endDay: end, timingSet: o.roadmapStartDay !== null, phase: phaseOf(startDay, end) };
  });
  const itemIds = new Set(items.map((i) => i.id));
  const activityIds = new Set(activities.map((a) => a.id));
  // Only dependencies between live records count: the initiative is approved and its prerequisite still exists.
  const live = deps.filter((d) => itemIds.has(d.opportunityId) && (d.prerequisiteActivityId ? activityIds.has(d.prerequisiteActivityId) : itemIds.has(d.prerequisiteOpportunityId!)));
  return { items, activities, deps: live };
}

/** All dependency edges for the loop check: initiative needs activity or initiative. Activities never need initiatives. */
function edgesOf(deps: { opportunityId: string; prerequisiteActivityId: string | null; prerequisiteOpportunityId: string | null }[]): Edge[] {
  return deps.map((d) => ({ dependentId: d.opportunityId, prerequisiteId: (d.prerequisiteActivityId ?? d.prerequisiteOpportunityId)! }));
}

export async function getRoadmap(actorId: string, acquisitionId: string) {
  await requireAcquisitionAccess(actorId, acquisitionId);
  const { items, activities, deps } = await loadRoadmap(acquisitionId);
  const timed = [...items.map((i) => ({ id: i.id, startDay: i.startDay, durationDays: i.days })), ...activities];
  const conflicts = scheduleConflicts(timed, edgesOf(deps));
  const label = new Map<string, string>([...items.map((i) => [i.id, `${i.ref} ${i.title}`] as const), ...activities.map((a) => [a.id, `${a.ref} ${a.title}`] as const)]);
  const end = new Map(timed.map((t) => [t.id, endDay(t)]));
  return {
    items: items.map((i) => ({
      ...i,
      phaseLabel: PHASE_LABEL[i.phase],
      needs: deps
        .filter((d) => d.opportunityId === i.id)
        .map((d) => {
          const pre = (d.prerequisiteActivityId ?? d.prerequisiteOpportunityId)!;
          return { id: d.id, kind: d.prerequisiteActivityId ? ("activity" as const) : ("initiative" as const), label: label.get(pre) ?? "", endsOn: end.get(pre) ?? 0, conflict: conflicts.some((c) => c.dependentId === i.id && c.prerequisiteId === pre) };
        }),
    })),
    conflicts: conflicts.length,
    prerequisiteOptions: [
      ...activities.map((a) => ({ value: `activity:${a.id}`, label: `100-day plan: ${a.ref} ${a.title}` })),
      ...items.map((i) => ({ value: `initiative:${i.id}`, label: `Initiative: ${i.ref} ${i.title}` })),
    ],
  };
}

export type Roadmap = Awaited<ReturnType<typeof getRoadmap>>;

async function approvedOpportunity(acquisitionId: string, id: string) {
  const o = await db.opportunity.findFirst({ where: { id, acquisitionId } });
  if (!o) throw new GrowthError("Opportunity not found.");
  if (o.status !== "APPROVED") throw new GrowthError("Only approved opportunities are on the roadmap.");
  return o;
}

/** Set when an initiative runs on the roadmap. Null for both goes back to the default from the business case. */
export async function setRoadmapTiming(actorId: string, acquisitionId: string, id: string, startDay: number | null, days: number | null) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  const o = await approvedOpportunity(acquisitionId, id);
  if ((startDay === null) !== (days === null)) throw new GrowthError("Give both the start day and the length, or neither.");
  if (startDay !== null && days !== null) {
    try {
      checkTiming(startDay, days);
    } catch (e) {
      throw new GrowthError((e as Error).message);
    }
  }
  await db.opportunity.update({ where: { id }, data: { roadmapStartDay: startDay, roadmapDays: days } });
  await audit(acquisitionId, actorId, "roadmap.timing_set", id, { startDay: o.roadmapStartDay, days: o.roadmapDays }, { startDay, days });
}

/**
 * Record that an initiative can't start until a 100-day plan activity or another initiative has finished.
 * `prerequisite` is "activity:<id>" or "initiative:<id>". Loops are refused; returns whether the timing conflicts.
 */
export async function addRoadmapDependency(actorId: string, acquisitionId: string, opportunityId: string, prerequisite: string) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  const o = await approvedOpportunity(acquisitionId, opportunityId);
  const [kind, preId] = prerequisite.split(":");
  if (!preId || (kind !== "activity" && kind !== "initiative")) throw new GrowthError("Choose what it depends on.");
  const { items, activities, deps } = await loadRoadmap(acquisitionId);
  const pre = kind === "activity" ? activities.find((a) => a.id === preId) : items.find((i) => i.id === preId);
  if (!pre) throw new GrowthError(kind === "activity" ? "Activity not found." : "Only approved initiatives can be prerequisites.");
  const edges = edgesOf(deps);
  if (edges.some((e) => e.dependentId === opportunityId && e.prerequisiteId === preId)) throw new GrowthError("That dependency already exists.");
  if (wouldCreateCycle(edges, opportunityId, preId)) {
    throw new GrowthError(preId === opportunityId ? "An initiative can't depend on itself." : `That would create a loop: ${pre.ref} already depends, directly or indirectly, on ${o.ref}.`);
  }
  const dep = await db.roadmapDependency.create({
    data: { opportunityId, prerequisiteActivityId: kind === "activity" ? preId : null, prerequisiteOpportunityId: kind === "initiative" ? preId : null },
  });
  await audit(acquisitionId, actorId, "roadmap.dependency_added", opportunityId, undefined, { prerequisite, dependencyId: dep.id });
  const me = items.find((i) => i.id === opportunityId)!;
  const preEnd = "endDay" in pre ? pre.endDay : endDay(pre);
  return { conflict: me.startDay <= preEnd, startsOn: me.startDay, prerequisiteEnds: preEnd };
}

export async function removeRoadmapDependency(actorId: string, acquisitionId: string, dependencyId: string) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  const dep = await db.roadmapDependency.findFirst({ where: { id: dependencyId, opportunity: { acquisitionId } } });
  if (!dep) throw new GrowthError("Dependency not found.");
  await db.roadmapDependency.delete({ where: { id: dependencyId } });
  await audit(acquisitionId, actorId, "roadmap.dependency_removed", dep.opportunityId, { prerequisiteActivityId: dep.prerequisiteActivityId, prerequisiteOpportunityId: dep.prerequisiteOpportunityId });
}

/** Approved thesis objectives and what addresses each: plan activities generated from it, approved initiatives linked to it. */
export async function getThesisCoverage(actorId: string, acquisitionId: string) {
  await requireAcquisitionAccess(actorId, acquisitionId);
  const [objectives, activities, opps] = await Promise.all([
    db.thesisItem.findMany({ where: { acquisitionId, status: "APPROVED", kind: "OBJECTIVE" }, orderBy: { createdAt: "asc" } }),
    db.activity.findMany({ where: { acquisitionId, removed: false, sourceType: "THESIS_OBJECTIVE" }, select: { ref: true, title: true, sourceId: true } }),
    db.opportunity.findMany({ where: { acquisitionId, status: "APPROVED", thesisItemId: { not: null } }, select: { ref: true, title: true, thesisItemId: true } }),
  ]);
  const rows = objectives.map((t) => {
    const acts = activities.filter((a) => a.sourceId === t.id).map((a) => `${a.ref} ${a.title}`);
    const inits = opps.filter((o) => o.thesisItemId === t.id).map((o) => `${o.ref} ${o.title}`);
    return { id: t.id, title: t.title, successMeasure: t.successMeasure, activities: acts, initiatives: inits, covered: acts.length + inits.length > 0 };
  });
  return { rows, covered: rows.filter((r) => r.covered).length, total: rows.length };
}

export type ThesisCoverage = Awaited<ReturnType<typeof getThesisCoverage>>;
