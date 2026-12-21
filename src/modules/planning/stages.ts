import { db } from "@/lib/db";
import type { DealStage } from "@/generated/prisma/enums";
import { EDITOR_ROLES, requireAcquisitionAccess } from "@/security/access";
import { dayToDate, endDay } from "./dependencies";
import { PlanningError } from "./errors";

/**
 * Deal stages and the completion date (FR-23). A2IK records transaction milestones; it never executes or authorises
 * a transaction. Plan activities are stored as days from completion, so a new completion date would move every
 * date in the plan: once a plan exists, a new date is therefore proposed first, shown as a before-and-after, and
 * applied only when a person accepts it.
 */
async function audit(acquisitionId: string, actorId: string, action: string, entityType: string, entityId: string, before?: object, after?: object) {
  await db.auditEvent.create({ data: { acquisitionId, actorId, action, entityType, entityId, before, after } });
}

/** Stages a person can record. "Plan approved" is set only by the Portfolio Director's plan approval. */
export const RECORDABLE_STAGES: DealStage[] = ["LOI", "DUE_DILIGENCE", "INVESTMENT_APPROVAL", "SPA_SIGNED", "COMPLETED", "POST_CLOSE", "ON_HOLD", "ABANDONED", "ARCHIVED"];
const NEEDS_NOTE: DealStage[] = ["ON_HOLD", "ABANDONED", "ARCHIVED"];

const sameDay = (a: Date | null, b: Date | null) => Boolean(a && b && a.toISOString().slice(0, 10) === b.toISOString().slice(0, 10));

async function hasPlan(acquisitionId: string) {
  return (await db.activity.count({ where: { acquisitionId, removed: false } })) > 0;
}

export type CompletionResult = { applied: boolean; proposalId?: string };

/**
 * Set or change the expected completion date. With no plan yet (or no date yet) it applies at once; otherwise
 * it becomes a proposal that a person accepts or rejects. A newer proposal replaces an older waiting one.
 */
export async function changeCompletionDate(actorId: string, acquisitionId: string, toDate: Date | null, reason: string): Promise<CompletionResult> {
  const membership = await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  const from = membership.acquisition.expectedCompletion;
  if (toDate && Number.isNaN(toDate.getTime())) throw new PlanningError("Enter a valid date.");
  if (sameDay(from, toDate)) return { applied: true };

  if (!from || !toDate || !(await hasPlan(acquisitionId))) {
    await db.acquisition.update({ where: { id: acquisitionId }, data: { expectedCompletion: toDate } });
    await audit(acquisitionId, actorId, "acquisition.completion_date_set", "Acquisition", acquisitionId, { expectedCompletion: from }, { expectedCompletion: toDate, reason });
    return { applied: true };
  }
  const [, proposal] = await db.$transaction([
    db.planDateChange.updateMany({ where: { acquisitionId, status: "PROPOSED" }, data: { status: "SUPERSEDED" } }),
    db.planDateChange.create({ data: { acquisitionId, fromDate: from, toDate, reason: reason.trim().slice(0, 500) || "Completion date changed", proposedById: actorId } }),
  ]);
  await audit(acquisitionId, actorId, "plan.date_change_proposed", "PlanDateChange", proposal.id, { expectedCompletion: from }, { expectedCompletion: toDate, reason });
  return { applied: false, proposalId: proposal.id };
}

/** The waiting date change, with every activity's dates before and after, and activities that would already be late. */
export async function getDateChangePreview(actorId: string, acquisitionId: string, today = new Date()) {
  await requireAcquisitionAccess(actorId, acquisitionId);
  const proposal = await db.planDateChange.findFirst({ where: { acquisitionId, status: "PROPOSED" }, orderBy: { createdAt: "desc" } });
  if (!proposal || !proposal.fromDate) return null;
  const activities = await db.activity.findMany({ where: { acquisitionId, removed: false }, orderBy: [{ startDay: "asc" }, { ref: "asc" }] });
  const todayUtc = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  const rows = activities.map((a) => {
    const newStart = dayToDate(proposal.toDate, a.startDay);
    return {
      id: a.id,
      ref: a.ref,
      title: a.title,
      oldStart: dayToDate(proposal.fromDate!, a.startDay),
      oldEnd: dayToDate(proposal.fromDate!, endDay(a)),
      newStart,
      newEnd: dayToDate(proposal.toDate, endDay(a)),
      /** The new start date has already passed: the activity would begin late. */
      late: newStart < todayUtc,
    };
  });
  const shiftDays = Math.round((proposal.toDate.getTime() - proposal.fromDate.getTime()) / 86_400_000);
  return { ...proposal, shiftDays, rows, late: rows.filter((r) => r.late).length };
}

export async function decideDateChange(actorId: string, acquisitionId: string, id: string, accept: boolean) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  const proposal = await db.planDateChange.findFirst({ where: { id, acquisitionId } });
  if (!proposal) throw new PlanningError("Date change not found.");
  if (proposal.status !== "PROPOSED") throw new PlanningError("This date change has already been decided.");
  await db.$transaction([
    db.planDateChange.update({ where: { id }, data: { status: accept ? "APPROVED" : "REJECTED", decidedById: actorId, decidedAt: new Date() } }),
    ...(accept ? [db.acquisition.update({ where: { id: acquisitionId }, data: { expectedCompletion: proposal.toDate } })] : []),
  ]);
  await audit(acquisitionId, actorId, accept ? "plan.date_change_accepted" : "plan.date_change_rejected", "PlanDateChange", id, { expectedCompletion: proposal.fromDate }, { expectedCompletion: accept ? proposal.toDate : proposal.fromDate });
}

/**
 * Record a deal milestone (SPA signed, completion, on hold and so on) with the date it happened.
 * Recording completion on a date other than the expected one proposes moving the plan to that date.
 */
export async function recordStage(actorId: string, acquisitionId: string, input: { stage: DealStage; occurredOn: Date; note: string }) {
  const membership = await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  if (!RECORDABLE_STAGES.includes(input.stage)) throw new PlanningError("Choose a stage. Plan approval is recorded by the Portfolio Director's approval.");
  if (Number.isNaN(input.occurredOn.getTime())) throw new PlanningError("Enter the date it happened.");
  const note = input.note.trim().slice(0, 500);
  if (NEEDS_NOTE.includes(input.stage) && !note) throw new PlanningError("Give a reason for putting the deal on hold, abandoning or archiving it.");

  const event = await db.stageEvent.create({ data: { acquisitionId, stage: input.stage, occurredOn: input.occurredOn, note: note || null, recordedById: actorId } });
  await db.acquisition.update({ where: { id: acquisitionId }, data: { stage: input.stage } });
  await audit(acquisitionId, actorId, "deal.stage_recorded", "StageEvent", event.id, { stage: membership.acquisition.stage }, { stage: input.stage, occurredOn: input.occurredOn, note });

  let dateChange: CompletionResult | null = null;
  if (input.stage === "COMPLETED" && !sameDay(membership.acquisition.expectedCompletion, input.occurredOn)) {
    dateChange = await changeCompletionDate(actorId, acquisitionId, input.occurredOn, `Completion recorded on ${input.occurredOn.toISOString().slice(0, 10)}`);
  }
  return { eventId: event.id, dateChange };
}

export async function getStageHistory(actorId: string, acquisitionId: string) {
  await requireAcquisitionAccess(actorId, acquisitionId);
  return db.stageEvent.findMany({ where: { acquisitionId }, orderBy: [{ occurredOn: "asc" }, { createdAt: "asc" }] });
}
