import { db } from "@/lib/db";
import { PEOPLE_ROLES } from "@/security/access";
import { PeopleError, requirePeopleEditor } from "./access";
import { checksApply, CHECKS_VERSION, EMPLOYMENT_CHECKS } from "./library";

/**
 * Employment checks (D-32): questions for a UK employment lawyer. A2IK records who answered, when and what they said.
 * It never works out or suggests an answer. While one is open, approval gate 1 fails.
 */
export async function startEmploymentChecks(actorId: string, acquisitionId: string) {
  const { acquisition } = await requirePeopleEditor(actorId, acquisitionId);
  if (!checksApply(acquisition.country)) throw new PeopleError("These questions are about UK law, and this deal isn't in the UK.");
  const { count } = await db.employmentCheck.createMany({ data: EMPLOYMENT_CHECKS.map((c) => ({ acquisitionId, libraryKey: c.key, dueDay: c.dueDay })), skipDuplicates: true });
  await db.auditEvent.create({ data: { acquisitionId, actorId, action: "employment_checks.started", entityType: "Acquisition", entityId: acquisitionId, after: { library: CHECKS_VERSION, added: count } } });
  return count;
}

async function load(acquisitionId: string, id: string) {
  const check = await db.employmentCheck.findFirst({ where: { id, acquisitionId } });
  if (!check) throw new PeopleError("Check not found.");
  return { ...check, title: EMPLOYMENT_CHECKS.find((c) => c.key === check.libraryKey)?.question ?? check.libraryKey };
}

export async function assignCheck(actorId: string, acquisitionId: string, id: string, input: { ownerId: string | null; dueDay: number }) {
  await requirePeopleEditor(actorId, acquisitionId);
  const check = await load(acquisitionId, id);
  if (!Number.isInteger(input.dueDay) || input.dueDay < -180 || input.dueDay > 100) throw new PeopleError("Enter the deadline as days from completion, from -180 to 100.");
  if (input.ownerId) {
    const owner = await db.acquisitionMember.findUnique({ where: { acquisitionId_userId: { acquisitionId, userId: input.ownerId } } });
    if (!owner || !PEOPLE_ROLES.includes(owner.role)) throw new PeopleError("Choose someone who can open the People page.");
  }
  await db.$transaction([
    db.employmentCheck.update({ where: { id }, data: { ownerId: input.ownerId, dueDay: input.dueDay } }),
    db.auditEvent.create({ data: { acquisitionId, actorId, action: "employment_check.assigned", entityType: "EmploymentCheck", entityId: id, before: { ownerId: check.ownerId, dueDay: check.dueDay }, after: { title: check.title, ...input } } }),
  ]);
}

export async function recordAnswer(actorId: string, acquisitionId: string, id: string, input: { answer: string; answeredBy: string; answeredOn: Date | null }) {
  await requirePeopleEditor(actorId, acquisitionId);
  const check = await load(acquisitionId, id);
  if (check.answer) throw new PeopleError("This check already has an answer. Reopen it first.");
  const answer = input.answer.trim().slice(0, 4000);
  const answeredBy = input.answeredBy.trim().slice(0, 200);
  if (!answer) throw new PeopleError("Write down what the specialist said.");
  if (!answeredBy || !input.answeredOn) throw new PeopleError("Say which specialist answered, and when.");
  if (input.answeredOn.getTime() > Date.now()) throw new PeopleError("The date of the answer can't be in the future.");
  await db.$transaction([
    db.employmentCheck.update({ where: { id }, data: { answer, answeredBy, answeredOn: input.answeredOn, recordedById: actorId } }),
    db.auditEvent.create({ data: { acquisitionId, actorId, action: "employment_check.answer_recorded", entityType: "EmploymentCheck", entityId: id, after: { title: check.title, answer, answeredBy, answeredOn: input.answeredOn.toISOString().slice(0, 10) } } }),
  ]);
}

/** The law or the plan changed, or the answer was wrong. The old answer stays in the audit trail. */
export async function reopenCheck(actorId: string, acquisitionId: string, id: string, reason: string) {
  await requirePeopleEditor(actorId, acquisitionId);
  const check = await load(acquisitionId, id);
  if (!check.answer) throw new PeopleError("This check is already open.");
  if (!reason.trim()) throw new PeopleError("Say why it needs a new answer.");
  await db.$transaction([
    db.employmentCheck.update({ where: { id }, data: { answer: null, answeredBy: null, answeredOn: null, recordedById: null } }),
    db.auditEvent.create({ data: { acquisitionId, actorId, action: "employment_check.reopened", entityType: "EmploymentCheck", entityId: id, before: { answer: check.answer, answeredBy: check.answeredBy }, after: { title: check.title, reason: reason.trim().slice(0, 1000) } } }),
  ]);
}
