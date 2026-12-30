import { db } from "@/lib/db";
import type { DealStage } from "@/generated/prisma/enums";
import { dayToDate } from "@/modules/planning/dependencies";
import { stagesReached } from "@/security/stage-permissions";
import { PeopleError, requirePeopleAccess, requirePeopleEditor } from "./access";
import { CHECK_IN_DAYS, checkInOffset, checkInProblem, STATEMENTS, type CheckInTotals } from "./change-plan";

/**
 * Staff check-ins at Day 30, 60 and 100 (D-34). HR runs the survey outside A2IK and types in company-wide totals.
 * There is nowhere to put a name, a team or a comment, so no individual answer can be stored.
 */

/** Check-ins whose day has come. None before completion is recorded. */
export async function openCheckIns(acquisition: { id: string; stage: DealStage; expectedCompletion: Date | null }, today: Date): Promise<{ day: number; due: Date }[]> {
  const completion = acquisition.expectedCompletion;
  const events = await db.stageEvent.findMany({ where: { acquisitionId: acquisition.id }, select: { stage: true } });
  if (!completion || !stagesReached(acquisition.stage, events.map((e) => e.stage)).completed) return [];
  const done = await db.staffCheckIn.findMany({ where: { acquisitionId: acquisition.id }, select: { day: true } });
  return CHECK_IN_DAYS.map((day) => ({ day, due: dayToDate(completion, checkInOffset(day)) })).filter((c) => c.due <= today && !done.some((d) => d.day === c.day));
}

export async function recordCheckIn(actorId: string, acquisitionId: string, input: { day: number; responses: number; totals: CheckInTotals }, today = new Date()) {
  const { acquisition } = await requirePeopleEditor(actorId, acquisitionId);
  if (!CHECK_IN_DAYS.includes(input.day)) throw new PeopleError("Check-ins are at Day 30, 60 and 100 only.");
  const problem = checkInProblem(input.responses, input.totals);
  if (problem) throw new PeopleError(problem);
  if (!(await openCheckIns(acquisition, today)).some((c) => c.day === input.day)) throw new PeopleError(`The Day ${input.day} check-in is either recorded already or not due yet.`);
  // Only the known statements and their three counts are kept.
  const totals = Object.fromEntries(STATEMENTS.map(({ key }) => [key, { agree: input.totals[key].agree, neutral: input.totals[key].neutral, disagree: input.totals[key].disagree }]));
  await db.$transaction(async (tx) => {
    const c = await tx.staffCheckIn.create({ data: { acquisitionId, day: input.day, responses: input.responses, totals, recordedById: actorId } });
    await tx.auditEvent.create({ data: { acquisitionId, actorId, action: "check_in.recorded", entityType: "StaffCheckIn", entityId: c.id, after: { title: `Day ${input.day}`, responses: input.responses, totals } } });
  });
}

/** Remove totals that were typed in wrongly, so they can be entered again. The old ones stay in the audit trail. */
export async function removeCheckIn(actorId: string, acquisitionId: string, id: string) {
  await requirePeopleEditor(actorId, acquisitionId);
  const c = await db.staffCheckIn.findFirst({ where: { id, acquisitionId } });
  if (!c) throw new PeopleError("Check-in not found.");
  await db.$transaction([
    db.staffCheckIn.delete({ where: { id } }),
    db.auditEvent.create({ data: { acquisitionId, actorId, action: "check_in.removed", entityType: "StaffCheckIn", entityId: id, before: { responses: c.responses, totals: c.totals as CheckInTotals }, after: { title: `Day ${c.day}` } } }),
  ]);
}

export async function setCheckInAction(actorId: string, acquisitionId: string, id: string, action: string) {
  const { canDescribeChange } = await requirePeopleAccess(actorId, acquisitionId);
  if (!canDescribeChange) throw new PeopleError("Only the Integration Manager says what happens next.");
  const c = await db.staffCheckIn.findFirst({ where: { id, acquisitionId } });
  if (!c) throw new PeopleError("Check-in not found.");
  const text = action.trim().slice(0, 2000);
  if (!text) throw new PeopleError("Say what you will do.");
  await db.$transaction([
    db.staffCheckIn.update({ where: { id }, data: { action: text } }),
    db.auditEvent.create({ data: { acquisitionId, actorId, action: "check_in.action_set", entityType: "StaffCheckIn", entityId: id, before: { action: c.action }, after: { title: `Day ${c.day}`, action: text } } }),
  ]);
}
