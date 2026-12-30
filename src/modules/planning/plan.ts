import { db } from "@/lib/db";
import type { AcquisitionRole, ActivityProgress } from "@/generated/prisma/enums";
import { isWorkstream } from "@/modules/assessment/library";
import { EDITOR_ROLES, requireAcquisitionAccess } from "@/security/access";
import { scheduleConflicts, wouldCreateCycle, type Conflict } from "./dependencies";
import { PlanningError } from "./errors";
import { requireMayMove } from "./owners";
import { refuseIfPaused } from "./paused";
import { generatePlan, type PlanInputs } from "./generate";
import { phaseForDay, RULES_VERSION, type Priority } from "./library";

/**
 * The 100-day plan (FR-10): generate draft activities from approved records, then let people edit it.
 *
 * Regeneration is safe to repeat:
 *   - a new qualifying record adds an activity;
 *   - an activity a person has edited keeps the person's changes;
 *   - an activity whose record no longer qualifies (say, the risk was rejected) is flagged, not deleted;
 *   - activities people added by hand are never touched.
 * Every change writes an AuditEvent.
 */
const PD_ONLY: AcquisitionRole[] = ["PORTFOLIO_DIRECTOR"];
export const FIRST_DAY = -90;
export const LAST_DAY = 365;

async function audit(acquisitionId: string, actorId: string, action: string, entityType: string, entityId: string, before?: object, after?: object) {
  await db.auditEvent.create({ data: { acquisitionId, actorId, action, entityType, entityId, before, after } });
}

const formatRef = (n: number) => `A-${String(n).padStart(3, "0")}`;

async function nextRefNumber(acquisitionId: string): Promise<number> {
  const refs = await db.activity.findMany({ where: { acquisitionId }, select: { ref: true } });
  return refs.reduce((max, r) => Math.max(max, Number(r.ref.slice(2)) || 0), 0) + 1;
}

/** Approved records only: the plan never builds on anything a person hasn't approved. */
export async function approvedPlanInputs(acquisitionId: string): Promise<PlanInputs> {
  const approved = { acquisitionId, status: "APPROVED" as const };
  const [risks, maturity, objectives, mandate, tom, obligations, keyRoles, retention] = await Promise.all([
    db.risk.findMany({ where: approved }),
    db.maturityAssessment.findMany({ where: approved }),
    db.thesisItem.findMany({ where: { ...approved, kind: "OBJECTIVE" } }),
    db.mandateItem.findMany({ where: approved }),
    db.tomDecision.findMany({ where: approved }),
    db.obligation.findMany({ where: approved }),
    db.keyRole.findMany({ where: approved }),
    db.retentionPackage.findMany({ where: approved }),
  ]);
  return { risks, maturity, objectives, mandate, tom, obligations, keyRoles, retention };
}

export type GenerateResult = { added: number; updated: number; keptEdits: number; flagged: number; rulesVersion: string };

export async function generateActivities(actorId: string, acquisitionId: string): Promise<GenerateResult> {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  const drafts = generatePlan(await approvedPlanInputs(acquisitionId));
  const existing = await db.activity.findMany({ where: { acquisitionId, origin: "GENERATED" } });
  const byKey = new Map(existing.map((a) => [`${a.ruleKey}|${a.sourceId}`, a]));
  const result: GenerateResult = { added: 0, updated: 0, keptEdits: 0, flagged: 0, rulesVersion: RULES_VERSION };
  let next = await nextRefNumber(acquisitionId);

  await db.$transaction(async (tx) => {
    for (const d of drafts) {
      const key = `${d.ruleKey}|${d.sourceId}`;
      const found = byKey.get(key);
      byKey.delete(key);
      const fields = {
        title: d.title,
        description: d.description,
        workstream: d.workstream,
        phase: d.phase,
        startDay: d.startDay,
        durationDays: d.durationDays,
        priority: d.priority,
        mandatory: d.mandatory,
        ownerRole: d.ownerRole,
        successCriteria: d.successCriteria,
        effortDays: d.effortDays,
        costGbp: d.costGbp,
      };
      if (!found) {
        await tx.activity.create({ data: { acquisitionId, ref: formatRef(next++), origin: "GENERATED", ruleKey: d.ruleKey, sourceType: d.sourceType, sourceId: d.sourceId, ...fields } });
        result.added++;
      } else if (found.editedByPerson || found.removed) {
        // A person edited or removed it: their decision stands.
        if (found.sourceNoLongerApplies) await tx.activity.update({ where: { id: found.id }, data: { sourceNoLongerApplies: false } });
        result.keptEdits++;
      } else {
        await tx.activity.update({ where: { id: found.id }, data: { ...fields, sourceNoLongerApplies: false } });
        result.updated++;
      }
    }
    // Whatever is left was generated before but its record no longer qualifies.
    for (const gone of byKey.values()) {
      if (!gone.sourceNoLongerApplies) await tx.activity.update({ where: { id: gone.id }, data: { sourceNoLongerApplies: true } });
      result.flagged++;
    }
  });

  await audit(acquisitionId, actorId, "plan.generated", "Acquisition", acquisitionId, undefined, result);
  return result;
}

export type ActivityInput = {
  title: string;
  description?: string | null;
  workstream: string;
  startDay: number;
  durationDays: number;
  priority: Priority;
  ownerRole?: string | null;
  successCriteria: string;
  effortDays?: number | null;
  costGbp?: number | null;
};

function checkActivity(input: ActivityInput) {
  const title = input.title.trim();
  if (!title) throw new PlanningError("Give the activity a title.");
  if (title.length > 300) throw new PlanningError("The title is too long (at most 300 characters).");
  if (!isWorkstream(input.workstream)) throw new PlanningError("Choose a workstream from the list.");
  if (!Number.isInteger(input.startDay) || input.startDay < FIRST_DAY || input.startDay > LAST_DAY) {
    throw new PlanningError(`The start day must be a whole number from ${FIRST_DAY} to ${LAST_DAY} (day 0 is completion).`);
  }
  if (!Number.isInteger(input.durationDays) || input.durationDays < 1 || input.durationDays > 365) throw new PlanningError("The duration must be from 1 to 365 days.");
  if (!["CRITICAL", "HIGH", "NORMAL"].includes(input.priority)) throw new PlanningError("Choose a priority.");
  if (!input.successCriteria.trim()) throw new PlanningError("Say how you'll know the activity is done (success criteria).");
  for (const [name, v] of [["Effort", input.effortDays], ["Cost", input.costGbp]] as const) {
    if (v !== null && v !== undefined && (!Number.isInteger(v) || v < 0)) throw new PlanningError(`${name} must be a whole number of 0 or more.`);
  }
  return {
    title,
    description: input.description?.trim() || null,
    workstream: input.workstream,
    phase: phaseForDay(input.startDay),
    startDay: input.startDay,
    durationDays: input.durationDays,
    priority: input.priority,
    ownerRole: input.ownerRole?.trim() || null,
    successCriteria: input.successCriteria.trim(),
    effortDays: input.effortDays ?? null,
    costGbp: input.costGbp ?? null,
  };
}

export async function addActivity(actorId: string, acquisitionId: string, input: ActivityInput) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  const data = checkActivity(input);
  const created = await db.activity.create({ data: { acquisitionId, ref: formatRef(await nextRefNumber(acquisitionId)), origin: "MANUAL", ...data } });
  await audit(acquisitionId, actorId, "activity.added", "Activity", created.id, undefined, data);
  return created;
}

/** Edit an activity. A generated activity is then marked as edited, so regeneration keeps the person's version. */
export async function editActivity(actorId: string, acquisitionId: string, id: string, input: ActivityInput) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  const before = await db.activity.findFirst({ where: { id, acquisitionId, removed: false } });
  if (!before) throw new PlanningError("Activity not found.");
  const data = checkActivity(input);
  await db.activity.update({ where: { id }, data: { ...data, editedByPerson: before.origin === "GENERATED" ? true : before.editedByPerson } });
  const was = Object.fromEntries(Object.keys(data).map((k) => [k, before[k as keyof typeof before]]));
  await audit(acquisitionId, actorId, "activity.edited", "Activity", id, was, data);
  return conflictsFor(acquisitionId, id);
}

/**
 * Take an activity out of the plan (kept for the audit trail). Its dependencies go with it.
 * Mandatory activities can only be removed by a Portfolio Director.
 */
export async function removeActivity(actorId: string, acquisitionId: string, id: string, reason: string) {
  const membership = await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  if (!reason.trim()) throw new PlanningError("Give a reason for removing the activity.");
  const activity = await db.activity.findFirst({ where: { id, acquisitionId, removed: false } });
  if (!activity) throw new PlanningError("Activity not found.");
  if (activity.mandatory && !PD_ONLY.includes(membership.role)) throw new PlanningError("This activity is mandatory. Only a Portfolio Director can remove it.");
  await db.$transaction([
    db.activityDependency.deleteMany({ where: { OR: [{ dependentId: id }, { prerequisiteId: id }] } }),
    db.activity.update({ where: { id }, data: { removed: true } }),
  ]);
  await audit(acquisitionId, actorId, "activity.removed", "Activity", id, { ref: activity.ref, title: activity.title }, { reason: reason.slice(0, 1000) });
}

async function liveEdges(acquisitionId: string) {
  return db.activityDependency.findMany({
    where: { dependent: { acquisitionId, removed: false }, prerequisite: { removed: false } },
    select: { id: true, dependentId: true, prerequisiteId: true },
  });
}

async function conflictsFor(acquisitionId: string, activityId: string): Promise<Conflict[]> {
  const [activities, edges] = await Promise.all([
    db.activity.findMany({ where: { acquisitionId, removed: false }, select: { id: true, startDay: true, durationDays: true } }),
    liveEdges(acquisitionId),
  ]);
  return scheduleConflicts(activities, edges).filter((c) => c.dependentId === activityId || c.prerequisiteId === activityId);
}

/**
 * Record that `dependentId` can't start until `prerequisiteId` has finished. Loops are refused.
 * A schedule conflict (the dependent starts too early) is allowed but returned, so the page can warn.
 */
export async function addDependency(actorId: string, acquisitionId: string, dependentId: string, prerequisiteId: string) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  const pair = await db.activity.findMany({ where: { acquisitionId, removed: false, id: { in: [dependentId, prerequisiteId] } }, select: { id: true, ref: true } });
  if (dependentId === prerequisiteId) throw new PlanningError("An activity can't depend on itself.");
  if (pair.length !== 2) throw new PlanningError("Activity not found.");
  const edges = await liveEdges(acquisitionId);
  if (edges.some((e) => e.dependentId === dependentId && e.prerequisiteId === prerequisiteId)) throw new PlanningError("That dependency already exists.");
  if (wouldCreateCycle(edges, dependentId, prerequisiteId)) {
    const ref = (id: string) => pair.find((p) => p.id === id)!.ref;
    throw new PlanningError(`That would create a loop: ${ref(prerequisiteId)} already depends, directly or indirectly, on ${ref(dependentId)}.`);
  }
  const dep = await db.activityDependency.create({ data: { dependentId, prerequisiteId } });
  await audit(acquisitionId, actorId, "dependency.added", "ActivityDependency", dep.id, undefined, { dependentId, prerequisiteId });
  return conflictsFor(acquisitionId, dependentId);
}

export async function removeDependency(actorId: string, acquisitionId: string, dependencyId: string) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  const dep = await db.activityDependency.findFirst({ where: { id: dependencyId, dependent: { acquisitionId } } });
  if (!dep) throw new PlanningError("Dependency not found.");
  await db.activityDependency.delete({ where: { id: dependencyId } });
  await audit(acquisitionId, actorId, "dependency.removed", "ActivityDependency", dependencyId, { dependentId: dep.dependentId, prerequisiteId: dep.prerequisiteId });
}

export const ACTIVITY_PROGRESS: { key: ActivityProgress; label: string }[] = [
  { key: "NOT_STARTED", label: "To do" },
  { key: "IN_PROGRESS", label: "In progress" },
  { key: "BLOCKED", label: "Blocked" },
  { key: "DONE", label: "Done" },
];

/**
 * Record how far an activity has got (deal board, decision D-31). Progress is kept apart from the fields the
 * Portfolio Director approves (see planContent in gates.ts), so it never makes an approved plan out of date.
 */
export async function setActivityProgress(actorId: string, acquisitionId: string, id: string, input: { progress: ActivityProgress; note: string }) {
  const { acquisition, role } = await requireAcquisitionAccess(actorId, acquisitionId);
  const activity = await db.activity.findFirst({ where: { id, acquisitionId, removed: false } });
  requireMayMove(role, actorId, activity?.ownerId ?? null);
  refuseIfPaused(acquisition.stage);
  if (!activity) throw new PlanningError("Activity not found.");
  if (!ACTIVITY_PROGRESS.some((p) => p.key === input.progress)) throw new PlanningError("Choose where the activity has got to.");
  const progressNote = input.note.trim().slice(0, 1000) || null;
  if (input.progress === "BLOCKED" && !progressNote) throw new PlanningError("Say what is blocking this activity.");
  if (activity.progress === input.progress && activity.progressNote === progressNote) return;
  await db.$transaction([
    db.activity.update({ where: { id }, data: { progress: input.progress, progressNote } }),
    db.auditEvent.create({
      data: {
        acquisitionId,
        actorId,
        action: "activity.progress_changed",
        entityType: "Activity",
        entityId: id,
        before: { status: activity.progress },
        after: { title: `${activity.ref} ${activity.title}`, status: input.progress, note: progressNote },
      },
    }),
  ]);
}
