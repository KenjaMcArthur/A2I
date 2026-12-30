import { db } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { EDITOR_ROLES, requireAcquisitionAccess } from "@/security/access";

/**
 * How long a deal is kept (decision D-33 part 2). Every deal has a review date; when it arrives, a person decides to
 * keep, archive or delete it. A2IK never deletes by itself. A deletion lock blocks every deletion in the deal.
 */
export class RetentionError extends Error {}

/** New deals are reviewed after a year. An illustrative default: a real retention period needs professional advice. */
export function defaultReviewDate(from: Date): Date {
  return new Date(Date.UTC(from.getUTCFullYear() + 1, from.getUTCMonth(), from.getUTCDate()));
}

const today = (now: Date) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
export const reviewIsDue = (reviewOn: Date | null, now = new Date()) => reviewOn !== null && reviewOn <= today(now);

async function audit(acquisitionId: string, actorId: string, action: string, before: object, after: object) {
  await db.auditEvent.create({ data: { acquisitionId, actorId, action, entityType: "Acquisition", entityId: acquisitionId, before, after } });
}

/** Set the next review date. If the current one has arrived, this is the decision to keep the deal. */
export async function setReviewDate(actorId: string, acquisitionId: string, date: string, now = new Date()): Promise<string> {
  const { acquisition } = await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  const next = /^\d{4}-\d\d-\d\d$/.test(date) ? new Date(`${date}T00:00:00Z`) : new Date(NaN);
  if (Number.isNaN(next.getTime())) throw new RetentionError("Enter a valid date.");
  if (next <= today(now)) throw new RetentionError("Choose a date after today.");
  if (next.getUTCFullYear() > now.getUTCFullYear() + 10) throw new RetentionError("Choose a date within the next ten years.");
  const kept = reviewIsDue(acquisition.reviewOn, now);
  await db.acquisition.update({ where: { id: acquisitionId }, data: { reviewOn: next } });
  await audit(acquisitionId, actorId, kept ? "retention.kept" : "retention.review_date_set", { reviewOn: acquisition.reviewOn }, { reviewOn: next, note: `Next review on ${date}` });
  return kept ? "Kept. The next review date is saved." : "Review date saved.";
}

/** Block or allow deletion. Both need a reason, which the decision register shows. */
export async function setDeletionLock(actorId: string, acquisitionId: string, locked: boolean, reason: string): Promise<string> {
  const { acquisition } = await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  const why = reason.trim().slice(0, 500);
  if (why.length < 3) throw new RetentionError("Give a reason.");
  if (locked === (acquisition.deletionLockReason !== null)) throw new RetentionError(locked ? "Deletion is already blocked." : "Deletion isn't blocked.");
  await db.acquisition.update({ where: { id: acquisitionId }, data: { deletionLockReason: locked ? why : null } });
  await audit(acquisitionId, actorId, locked ? "retention.deletion_blocked" : "retention.deletion_allowed", { lock: acquisition.deletionLockReason }, { reason: why });
  return locked ? "Nothing in this deal can be deleted until someone removes the block." : "Deletion is allowed again.";
}

/** Called inside every deletion's transaction. It locks the deal's row, so a block can't slip in halfway. */
export async function requireDeletable(tx: Prisma.TransactionClient, acquisitionId: string) {
  const [row] = await tx.$queryRaw<{ reason: string | null }[]>`SELECT "deletionLockReason" AS reason FROM "Acquisition" WHERE id = ${acquisitionId} FOR UPDATE`;
  if (row?.reason) throw new RetentionError(`Deletion is blocked for this deal: ${row.reason}`);
}
