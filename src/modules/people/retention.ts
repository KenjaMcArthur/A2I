import { db } from "@/lib/db";
import { citationsVisibleTo } from "@/security/access";
import { PeopleError, requirePeopleAccess, requirePeopleEditor } from "./access";

/**
 * Retention offers (D-34). The HR lead proposes, the Portfolio Director approves, and generating the plan then adds the
 * cost. An offer covers at least two roles and has one total, so no figure in A2IK is one person's pay.
 */
export const MIN_ROLES = 2;
const MAX_COST = 100_000_000;

export type NewPackage = { title: string; terms: string; totalCostGbp: number; roleIds: string[] };

export async function proposeRetention(actorId: string, acquisitionId: string, input: NewPackage) {
  const { levels } = await requirePeopleEditor(actorId, acquisitionId);
  const title = input.title.trim().slice(0, 200);
  const terms = input.terms.trim().slice(0, 2000);
  const roleIds = [...new Set(input.roleIds)];
  if (!title || !terms) throw new PeopleError("Give the offer a name and describe it.");
  if (!Number.isInteger(input.totalCostGbp) || input.totalCostGbp <= 0 || input.totalCostGbp > MAX_COST) throw new PeopleError("Enter the total cost in whole pounds, for example 60,000.");
  if (roleIds.length < MIN_ROLES) throw new PeopleError("Choose at least two roles. The total for a single role would show one person's pay.");
  const roles = await db.keyRole.findMany({ where: { id: { in: roleIds }, acquisitionId, status: "APPROVED", ...citationsVisibleTo(levels) }, select: { id: true, title: true, vacant: true } });
  if (roles.length !== roleIds.length) throw new PeopleError("Choose approved key roles only.");
  if (roles.some((r) => r.vacant)) throw new PeopleError("A vacant role has nobody to retain. Leave it out.");
  return db.$transaction(async (tx) => {
    const p = await tx.retentionPackage.create({ data: { acquisitionId, title, terms, totalCostGbp: input.totalCostGbp, proposedById: actorId, roles: { connect: roles.map((r) => ({ id: r.id })) } } });
    await tx.auditEvent.create({ data: { acquisitionId, actorId, action: "retention_offer.proposed", entityType: "RetentionPackage", entityId: p.id, after: { title, terms, totalCostGbp: input.totalCostGbp, roles: roles.map((r) => r.title) } } });
    return p;
  });
}

/** The Portfolio Director approves or rejects an offer, or takes back an approval. Rejecting needs a reason. */
export async function decideRetention(actorId: string, acquisitionId: string, id: string, decision: "APPROVED" | "REJECTED", note: string) {
  const { canApproveRetention } = await requirePeopleAccess(actorId, acquisitionId);
  if (!canApproveRetention) throw new PeopleError("Only a Portfolio Director decides retention offers.");
  const reason = note.trim().slice(0, 1000) || null;
  if (decision === "REJECTED" && !reason) throw new PeopleError("Give a reason for rejecting.");
  const p = await db.retentionPackage.findFirst({ where: { id, acquisitionId } });
  if (!p) throw new PeopleError("Offer not found.");
  await db.$transaction(async (tx) => {
    const { count } = await tx.retentionPackage.updateMany({
      where: { id, status: { in: decision === "APPROVED" ? ["PROPOSED"] : ["PROPOSED", "APPROVED"] } },
      data: { status: decision, decisionNote: reason, decidedById: actorId, decidedAt: new Date() },
    });
    if (count === 0) throw new PeopleError("This offer has already been decided.");
    await tx.auditEvent.create({
      data: { acquisitionId, actorId, action: decision === "APPROVED" ? "retention_offer.approved" : "retention_offer.rejected", entityType: "RetentionPackage", entityId: id, before: { status: p.status }, after: { title: p.title, status: decision, totalCostGbp: p.totalCostGbp, reason } },
    });
  });
}
