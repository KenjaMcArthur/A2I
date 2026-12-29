import { db } from "@/lib/db";
import type { AcquisitionRole } from "@/generated/prisma/enums";
import { EDITOR_ROLES, requireAcquisitionAccess } from "@/security/access";
import { LIBRARY_QUESTIONS, QUESTIONNAIRE_VERSION } from "./library";

/**
 * Due diligence questionnaires (FR-05). Questions are copied from the library into the acquisition, then
 * worked through: someone answers (citing approved facts where they can), and an Integration Manager or
 * Portfolio Director accepts the answer. Every step writes an AuditEvent.
 */
export class DdError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DdError";
  }
}

/** People who may draft answers. Accepting an answer is limited to EDITOR_ROLES. */
export const ANSWER_ROLES: AcquisitionRole[] = [...EDITOR_ROLES, "MA_TEAM", "FUNCTIONAL_LEAD", "ACQUIRED_LEADERSHIP"];

async function audit(acquisitionId: string, actorId: string, action: string, entityId: string, after?: object) {
  await db.auditEvent.create({ data: { acquisitionId, actorId, action, entityType: "DdQuestion", entityId, after } });
}

async function loadQuestion(acquisitionId: string, questionId: string) {
  const q = await db.ddQuestion.findFirst({ where: { id: questionId, acquisitionId } });
  if (!q) throw new DdError("Question not found.");
  return q;
}

/**
 * Copy the library questions into the acquisition. Safe to run again: questions already there keep their
 * wording and answers, and only missing ones are added (for deals started with an earlier library).
 */
export async function startDueDiligence(actorId: string, acquisitionId: string) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  const result = await db.ddQuestion.createMany({
    data: LIBRARY_QUESTIONS.map((q) => ({
      acquisitionId,
      workstream: q.workstream,
      libraryKey: q.key,
      text: q.text,
      guidance: q.guidance || null,
      priority: q.priority,
    })),
    skipDuplicates: true,
  });
  await db.auditEvent.create({
    data: { acquisitionId, actorId, action: "dd.started", entityType: "Acquisition", entityId: acquisitionId, after: { library: QUESTIONNAIRE_VERSION, added: result.count } },
  });
  return result.count;
}

export async function assignQuestion(actorId: string, acquisitionId: string, questionId: string, input: { ownerId: string | null; dueDate: Date | null }) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  await loadQuestion(acquisitionId, questionId);
  if (input.ownerId) {
    const member = await db.acquisitionMember.findUnique({ where: { acquisitionId_userId: { acquisitionId, userId: input.ownerId } } });
    if (!member) throw new DdError("The owner must be a member of this acquisition.");
  }
  await db.ddQuestion.update({ where: { id: questionId }, data: { ownerId: input.ownerId, dueDate: input.dueDate } });
  await audit(acquisitionId, actorId, "dd.assigned", questionId, { ownerId: input.ownerId, dueDate: input.dueDate?.toISOString() ?? null });
}

/**
 * Draft or replace an answer. Supporting facts must be APPROVED facts of this acquisition, so every
 * answer's evidence traces back to a verified quote. An accepted answer can't be changed here.
 */
export async function answerQuestion(actorId: string, acquisitionId: string, questionId: string, input: { answer: string; factIds: string[] }) {
  await requireAcquisitionAccess(actorId, acquisitionId, ANSWER_ROLES);
  const q = await loadQuestion(acquisitionId, questionId);
  if (q.status === "ACCEPTED") throw new DdError("This answer has already been accepted.");
  const answer = input.answer.trim();
  if (!answer) throw new DdError("Write an answer.");
  const factIds = [...new Set(input.factIds)];
  const facts = await db.fact.findMany({ where: { id: { in: factIds }, acquisitionId, status: "APPROVED" }, select: { id: true } });
  if (facts.length !== factIds.length) throw new DdError("Only approved facts from this acquisition can support an answer.");

  await db.ddQuestion.update({
    where: { id: questionId },
    data: {
      answer: answer.slice(0, 4000),
      status: "ANSWERED",
      answeredById: actorId,
      answeredAt: new Date(),
      supportingFacts: { set: facts.map((f) => ({ id: f.id })) },
    },
  });
  await audit(acquisitionId, actorId, "dd.answered", questionId, { factIds });
}

/** An Integration Manager or Portfolio Director accepts an answer, which makes the question complete. */
export async function acceptAnswer(actorId: string, acquisitionId: string, questionId: string) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  const q = await loadQuestion(acquisitionId, questionId);
  if (q.status !== "ANSWERED") throw new DdError("Only an answered question can be accepted.");
  await db.ddQuestion.update({ where: { id: questionId }, data: { status: "ACCEPTED", acceptedById: actorId, acceptedAt: new Date() } });
  await audit(acquisitionId, actorId, "dd.accepted", questionId);
}

/** Mark a question as not relevant to this deal. The reason is kept as the answer and in the audit trail. */
export async function markNotApplicable(actorId: string, acquisitionId: string, questionId: string, reason: string) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  const q = await loadQuestion(acquisitionId, questionId);
  if (q.status === "ACCEPTED") throw new DdError("This answer has already been accepted.");
  if (!reason.trim()) throw new DdError("Give a reason.");
  await db.ddQuestion.update({
    where: { id: questionId },
    data: { status: "NOT_APPLICABLE", answer: `Not applicable: ${reason.trim().slice(0, 1000)}`, acceptedById: actorId, acceptedAt: new Date() },
  });
  await audit(acquisitionId, actorId, "dd.not_applicable", questionId, { reason });
}
