import { db } from "@/lib/db";
import { EDITOR_ROLES, requireAcquisitionAccess } from "@/security/access";
import { impactsOf, InvalidRiskScoreError, scoreRisk } from "./scoring";

/**
 * Human review of proposed assessment records (thesis items, findings, risks, maturity ratings).
 * Only Integration Managers and Portfolio Directors decide. The AI never approves, and never accepts a risk:
 * approving a risk means "this risk is real and correctly described", not "we accept it".
 * Every decision writes an AuditEvent with the before and after values.
 */
export class AssessmentReviewError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AssessmentReviewError";
  }
}

export type RecordKind = "thesis" | "finding" | "risk" | "maturity";

type Reviewable = { id: string; status: string; citations: { quoteVerified: boolean }[] };

function requireReviewable(record: Reviewable | null): asserts record is Reviewable {
  if (!record) throw new AssessmentReviewError("Record not found.");
  if (record.status !== "PROPOSED") throw new AssessmentReviewError("This record has already been reviewed.");
}

/** Product rule 2: an approved record must rest on quotes that code found in the cited sections. */
function requireVerified(record: Reviewable) {
  if (record.citations.length === 0 || !record.citations.every((c) => c.quoteVerified)) {
    throw new AssessmentReviewError("A quote for this record could not be found in its source, so it can't be approved. Reject it instead.");
  }
}

async function audit(acquisitionId: string, actorId: string, action: string, entityType: string, entityId: string, before?: object, after?: object) {
  await db.auditEvent.create({ data: { acquisitionId, actorId, action, entityType, entityId, before, after } });
}

const reviewed = (actorId: string) => ({ reviewedById: actorId, reviewedAt: new Date() });

export async function approveThesisItem(actorId: string, acquisitionId: string, id: string) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  const item = await db.thesisItem.findFirst({ where: { id, acquisitionId }, include: { citations: true } });
  requireReviewable(item);
  requireVerified(item);
  await db.thesisItem.update({ where: { id }, data: { status: "APPROVED", ...reviewed(actorId) } });
  await audit(acquisitionId, actorId, "thesis.approved", "ThesisItem", id);
}

export async function approveFinding(actorId: string, acquisitionId: string, id: string) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  const finding = await db.finding.findFirst({ where: { id, acquisitionId }, include: { citations: true } });
  requireReviewable(finding);
  requireVerified(finding);
  await db.finding.update({ where: { id }, data: { status: "APPROVED", ...reviewed(actorId) } });
  await audit(acquisitionId, actorId, "finding.approved", "Finding", id);
}

export type RiskRatings = {
  likelihood: number;
  urgency: number;
  impacts: ReturnType<typeof impactsOf>;
  mitigation: string;
};

/**
 * Approve a risk, optionally with the reviewer's own ratings. The ratings are checked by the scoring code
 * (1 to 5, at least one impact); the score itself is never stored, it is always recalculated.
 */
export async function approveRisk(actorId: string, acquisitionId: string, id: string, edited?: RiskRatings & { reason: string }) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  const risk = await db.risk.findFirst({ where: { id, acquisitionId }, include: { citations: true } });
  requireReviewable(risk);
  requireVerified(risk);

  const before = { likelihood: risk.likelihood, urgency: risk.urgency, impacts: impactsOf(risk), mitigation: risk.mitigation };
  if (!edited) {
    await db.risk.update({ where: { id }, data: { status: "APPROVED", ...reviewed(actorId) } });
    await audit(acquisitionId, actorId, "risk.approved", "Risk", id, undefined, { score: scoreRisk({ ...before }).score });
    return;
  }

  if (!edited.reason.trim()) throw new AssessmentReviewError("Give a reason for changing the ratings.");
  if (!edited.mitigation.trim()) throw new AssessmentReviewError("A risk needs a mitigation.");
  let score;
  try {
    score = scoreRisk(edited);
  } catch (e) {
    if (e instanceof InvalidRiskScoreError) throw new AssessmentReviewError(e.message);
    throw e;
  }
  const i = edited.impacts;
  await db.risk.update({
    where: { id },
    data: {
      status: "APPROVED",
      ...reviewed(actorId),
      likelihood: edited.likelihood,
      urgency: edited.urgency,
      impactFinancial: i.financial,
      impactOperational: i.operational,
      impactLegal: i.legal,
      impactTechnology: i.technology,
      impactReputation: i.reputation,
      impactPeople: i.people,
      impactStrategic: i.strategic,
      mitigation: edited.mitigation.slice(0, 2000),
    },
  });
  await audit(acquisitionId, actorId, "risk.edited_and_approved", "Risk", id, before, {
    likelihood: edited.likelihood,
    urgency: edited.urgency,
    impacts: edited.impacts,
    mitigation: edited.mitigation,
    score: score.score,
    reason: edited.reason,
  });
}

/** The most records one batch can approve. */
export const MAX_BATCH = 100;

/**
 * Approve several thesis items, findings or risks at once ("routine batch review", PRD). Risks are approved
 * as proposed: changing a rating needs a reason, so that stays a one-at-a-time review. Maturity ratings and
 * obligations aren't batchable: each needs a target and reason, or a validation, from a person.
 * Every record is checked before anything changes; each approval still writes its own audit event.
 */
export async function approveRecords(actorId: string, acquisitionId: string, kind: "thesis" | "finding" | "risk", ids: string[]) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  const unique = [...new Set(ids)];
  if (unique.length === 0) throw new AssessmentReviewError("Tick at least one record to approve.");
  if (unique.length > MAX_BATCH) throw new AssessmentReviewError(`Approve at most ${MAX_BATCH} records at a time.`);
  const where = { id: { in: unique }, acquisitionId };
  const records: (Reviewable & { title: string })[] =
    kind === "thesis"
      ? await db.thesisItem.findMany({ where, include: { citations: true } })
      : kind === "finding"
        ? await db.finding.findMany({ where, include: { citations: true } })
        : await db.risk.findMany({ where, include: { citations: true } });
  if (records.length !== unique.length) throw new AssessmentReviewError("Record not found.");
  for (const r of records) {
    try {
      requireReviewable(r);
      requireVerified(r);
    } catch (e) {
      if (e instanceof AssessmentReviewError) throw new AssessmentReviewError(`${r.title}: ${e.message}`);
      throw e;
    }
  }
  for (const r of records) {
    if (kind === "thesis") await approveThesisItem(actorId, acquisitionId, r.id);
    else if (kind === "finding") await approveFinding(actorId, acquisitionId, r.id);
    else await approveRisk(actorId, acquisitionId, r.id);
  }
  return records.length;
}

/**
 * Approve a maturity rating. The reviewer must set the target level and say why: the target depends on
 * the company's size, the operating model and the strategy, so it is a human judgement (PRD section 4).
 * An earlier approved rating for the same function is marked SUPERSEDED, on the record.
 */
export async function approveMaturity(
  actorId: string,
  acquisitionId: string,
  id: string,
  input: { currentLevel: number | null; targetLevel: number; targetReason: string },
) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  const rating = await db.maturityAssessment.findFirst({ where: { id, acquisitionId }, include: { citations: true } });
  requireReviewable(rating);
  requireVerified(rating);
  const level = (v: number | null) => v === null || (Number.isInteger(v) && v >= 1 && v <= 5);
  if (!level(input.currentLevel)) throw new AssessmentReviewError("Current level must be Unknown or 1 to 5.");
  if (!level(input.targetLevel) || input.targetLevel === null) throw new AssessmentReviewError("Set a target level from 1 to 5.");
  if (!input.targetReason.trim()) throw new AssessmentReviewError("Explain why this target level is right for Atlas.");

  await db.$transaction(async (tx) => {
    const older = await tx.maturityAssessment.findMany({ where: { acquisitionId, workstream: rating.workstream, status: "APPROVED" } });
    for (const o of older) {
      await tx.maturityAssessment.update({ where: { id: o.id }, data: { status: "SUPERSEDED" } });
      await tx.auditEvent.create({ data: { acquisitionId, actorId, action: "maturity.superseded", entityType: "MaturityAssessment", entityId: o.id } });
    }
    await tx.maturityAssessment.update({
      where: { id },
      data: { status: "APPROVED", ...reviewed(actorId), currentLevel: input.currentLevel, targetLevel: input.targetLevel, targetReason: input.targetReason.slice(0, 1000) },
    });
    await tx.auditEvent.create({
      data: {
        acquisitionId,
        actorId,
        action: "maturity.approved",
        entityType: "MaturityAssessment",
        entityId: id,
        before: { currentLevel: rating.currentLevel },
        after: input,
      },
    });
  });
}

/** Reject any proposed record. The reason is kept in the audit trail. */
export async function rejectAssessmentRecord(actorId: string, acquisitionId: string, kind: RecordKind, id: string, reason: string) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  if (!reason.trim()) throw new AssessmentReviewError("Give a reason for rejecting.");
  const where = { id, acquisitionId };
  const include = { citations: true } as const;
  const data = { status: "REJECTED" as const, ...reviewed(actorId) };
  const record =
    kind === "thesis"
      ? await db.thesisItem.findFirst({ where, include })
      : kind === "finding"
        ? await db.finding.findFirst({ where, include })
        : kind === "risk"
          ? await db.risk.findFirst({ where, include })
          : await db.maturityAssessment.findFirst({ where, include });
  requireReviewable(record);
  if (kind === "thesis") await db.thesisItem.update({ where: { id }, data });
  else if (kind === "finding") await db.finding.update({ where: { id }, data });
  else if (kind === "risk") await db.risk.update({ where: { id }, data });
  else await db.maturityAssessment.update({ where: { id }, data });
  const entityType = { thesis: "ThesisItem", finding: "Finding", risk: "Risk", maturity: "MaturityAssessment" }[kind];
  await audit(acquisitionId, actorId, `${kind}.rejected`, entityType, id, undefined, { reason: reason.slice(0, 1000) });
}
