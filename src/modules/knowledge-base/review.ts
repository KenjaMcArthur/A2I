import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { EDITOR_ROLES, requireAcquisitionAccess } from "@/security/access";
import { getField } from "@/modules/profile-fields/catalogue";
import { comparableValue, slotKey } from "./values";

/**
 * Human review of proposed facts. Only Integration Managers and Portfolio Directors can decide.
 * Every decision writes a ReviewDecision and an AuditEvent. Nothing is overwritten silently: approving a
 * new value for a field that already has an approved value marks the old one SUPERSEDED, on the record.
 */
export class ReviewRejectedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ReviewRejectedError";
  }
}

async function loadProposedFact(actorId: string, acquisitionId: string, factId: string) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  const fact = await db.fact.findFirst({ where: { id: factId, acquisitionId }, include: { evidence: true } });
  if (!fact) throw new ReviewRejectedError("Fact not found.");
  if (fact.status !== "PROPOSED") throw new ReviewRejectedError("This fact has already been reviewed.");
  return fact;
}

/**
 * Product rule 2: an approved fact must rest on a quote that code found on the cited page.
 * If the AI's quote isn't there, a human can't approve it (even with edits); they reject it instead.
 */
function requireVerifiedEvidence(fact: { evidence: { quoteVerified: boolean }[] }) {
  if (fact.evidence.length === 0 || !fact.evidence.every((e) => e.quoteVerified)) {
    throw new ReviewRejectedError(
      "A quote for this fact could not be found in its source, so it can't be approved. Reject it and check the source document.",
    );
  }
}

function snapshot(f: { valueText: string; valueNumber: Prisma.Decimal | null; unit: string | null; period: string | null }) {
  return { valueText: f.valueText, valueNumber: f.valueNumber === null ? null : Number(f.valueNumber), unit: f.unit, period: f.period };
}

async function supersedePreviouslyApproved(
  tx: Prisma.TransactionClient,
  acquisitionId: string,
  approved: { id: string; fieldKey: string; period: string | null },
  actorId: string,
) {
  const others = await tx.fact.findMany({
    where: { acquisitionId, fieldKey: approved.fieldKey, status: "APPROVED", NOT: { id: approved.id } },
  });
  for (const old of others.filter((o) => slotKey(o) === slotKey(approved))) {
    await tx.fact.update({ where: { id: old.id }, data: { status: "SUPERSEDED" } });
    await tx.auditEvent.create({
      data: {
        acquisitionId,
        actorId,
        action: "fact.superseded",
        entityType: "Fact",
        entityId: old.id,
        before: snapshot(old),
        after: { supersededBy: approved.id },
      },
    });
  }
}

export async function approveFact(actorId: string, acquisitionId: string, factId: string) {
  const fact = await loadProposedFact(actorId, acquisitionId, factId);
  requireVerifiedEvidence(fact);
  return db.$transaction(async (tx) => {
    const updated = await tx.fact.update({ where: { id: fact.id }, data: { status: "APPROVED" } });
    await tx.reviewDecision.create({
      data: { acquisitionId, factId: fact.id, reviewerId: actorId, decision: "APPROVED", newValue: snapshot(fact) },
    });
    await tx.auditEvent.create({
      data: { acquisitionId, actorId, action: "fact.approved", entityType: "Fact", entityId: fact.id, after: snapshot(fact) },
    });
    await supersedePreviouslyApproved(tx, acquisitionId, updated, actorId);
    return updated;
  });
}

export async function editAndApproveFact(
  actorId: string,
  acquisitionId: string,
  factId: string,
  edit: { valueText: string; valueNumber: number | null; period: string | null; reason: string },
) {
  const fact = await loadProposedFact(actorId, acquisitionId, factId);
  requireVerifiedEvidence(fact);
  const field = getField(fact.fieldKey);
  if (!edit.reason.trim()) throw new ReviewRejectedError("Give a reason for the change.");
  if (!edit.valueText.trim()) throw new ReviewRejectedError("Enter a value.");
  if (field && field.type !== "text" && edit.valueNumber === null) {
    throw new ReviewRejectedError(`${field.label} needs a number.`);
  }
  const before = snapshot(fact);
  const after = {
    valueText: edit.valueText.trim(),
    valueNumber: field?.type === "text" ? null : edit.valueNumber,
    unit: fact.unit,
    period: edit.period?.trim() || null,
  };
  return db.$transaction(async (tx) => {
    const updated = await tx.fact.update({
      where: { id: fact.id },
      data: {
        status: "APPROVED",
        valueText: after.valueText,
        valueNumber: after.valueNumber === null ? null : new Prisma.Decimal(after.valueNumber),
        period: after.period,
      },
    });
    await tx.reviewDecision.create({
      data: {
        acquisitionId,
        factId: fact.id,
        reviewerId: actorId,
        decision: "EDITED_AND_APPROVED",
        previousValue: before,
        newValue: after,
        reason: edit.reason.trim(),
      },
    });
    await tx.auditEvent.create({
      data: { acquisitionId, actorId, action: "fact.edited_and_approved", entityType: "Fact", entityId: fact.id, before, after },
    });
    await supersedePreviouslyApproved(tx, acquisitionId, updated, actorId);
    return updated;
  });
}

export async function rejectFact(actorId: string, acquisitionId: string, factId: string, reason: string) {
  const fact = await loadProposedFact(actorId, acquisitionId, factId);
  if (!reason.trim()) throw new ReviewRejectedError("Give a reason for rejecting this fact.");
  return db.$transaction(async (tx) => {
    const updated = await tx.fact.update({ where: { id: fact.id }, data: { status: "REJECTED" } });
    await tx.reviewDecision.create({
      data: { acquisitionId, factId: fact.id, reviewerId: actorId, decision: "REJECTED", previousValue: snapshot(fact), reason: reason.trim() },
    });
    await tx.auditEvent.create({
      data: { acquisitionId, actorId, action: "fact.rejected", entityType: "Fact", entityId: fact.id, before: snapshot(fact), after: { reason: reason.trim() } },
    });
    return updated;
  });
}

/** The most facts one batch can approve, so a stray request can't approve a whole data room at once. */
export const MAX_BATCH = 100;

/**
 * Approve several proposed facts at once ("routine batch review", PRD). Every rule of a single approval
 * still applies to each fact: the reviewer's role, a quote that code found in the source, one decision and
 * one audit event per fact under the reviewer's name. On top, a batch refuses any fact whose field and
 * period has conflicting values: choosing between them is a judgement made one fact at a time.
 * Everything is checked before anything changes, so a refused batch approves nothing.
 */
export async function approveFacts(actorId: string, acquisitionId: string, factIds: string[]) {
  const ids = [...new Set(factIds)];
  if (ids.length === 0) throw new ReviewRejectedError("Tick at least one fact to approve.");
  if (ids.length > MAX_BATCH) throw new ReviewRejectedError(`Approve at most ${MAX_BATCH} facts at a time.`);
  const facts = [];
  for (const id of ids) {
    const fact = await loadProposedFact(actorId, acquisitionId, id);
    requireVerifiedEvidence(fact);
    facts.push(fact);
  }
  // A conflict is the same field and period with two different live values (as on the company profile).
  const live = await db.fact.findMany({
    where: { acquisitionId, fieldKey: { in: facts.map((f) => f.fieldKey) }, status: { in: ["PROPOSED", "APPROVED"] } },
  });
  for (const f of facts) {
    const rivals = live.filter((o) => o.id !== f.id && slotKey(o) === slotKey(f) && comparableValue(o) !== comparableValue(f));
    if (rivals.length > 0) {
      throw new ReviewRejectedError(
        `${getField(f.fieldKey)?.label ?? f.fieldKey}${f.period ? ` (${f.period})` : ""} has conflicting values, so it can't be approved in a batch. Review it on its own.`,
      );
    }
  }
  for (const f of facts) await approveFact(actorId, acquisitionId, f.id);
  return facts.length;
}
