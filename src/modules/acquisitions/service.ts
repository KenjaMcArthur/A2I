import { db } from "@/lib/db";
import { EDITOR_ROLES, requireAcquisitionAccess } from "@/security/access";
import { deleteStoredFile } from "@/modules/documents/storage";
import { defaultReviewDate, requireDeletable } from "./retention";
import { createAcquisitionSchema, type CreateAcquisitionInput } from "./schema";

export class DuplicateCodeNameError extends Error {
  constructor(codeName: string) {
    super(`An acquisition called "${codeName}" already exists.`);
    this.name = "DuplicateCodeNameError";
  }
}

/**
 * Create an acquisition workspace.
 * In one database transaction: create the acquisition, make the creator its
 * Integration Manager, and write an audit event. Either all three happen or none.
 */
export async function createAcquisition(actorId: string, rawInput: CreateAcquisitionInput) {
  const input = createAcquisitionSchema.parse(rawInput);
  const actor = await db.user.findUniqueOrThrow({ where: { id: actorId } });

  const existing = await db.acquisition.findUnique({
    where: { organisationId_codeName: { organisationId: actor.organisationId, codeName: input.codeName } },
  });
  if (existing) throw new DuplicateCodeNameError(input.codeName);

  return db.$transaction(async (tx) => {
    const acquisition = await tx.acquisition.create({
      data: { ...input, organisationId: actor.organisationId, stage: "LOI", isSynthetic: true, reviewOn: defaultReviewDate(new Date()) },
    });
    await tx.acquisitionMember.create({
      data: { acquisitionId: acquisition.id, userId: actorId, role: "INTEGRATION_MANAGER" },
    });
    await tx.auditEvent.create({
      data: {
        acquisitionId: acquisition.id,
        actorId,
        action: "acquisition.created",
        entityType: "Acquisition",
        entityId: acquisition.id,
        after: input,
      },
    });
    return acquisition;
  });
}

export class DeleteNotConfirmedError extends Error {
  constructor() {
    super("Type the acquisition's code name exactly as shown to confirm.");
    this.name = "DeleteNotConfirmedError";
  }
}

/** What a deletion removes, shown on the confirmation page so the person knows before they confirm. */
export async function getDeletionSummary(actorId: string, acquisitionId: string) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  const [documents, facts, risks, activities, opportunities, members] = await Promise.all([
    db.document.count({ where: { acquisitionId } }),
    db.fact.count({ where: { acquisitionId } }),
    db.risk.count({ where: { acquisitionId } }),
    db.activity.count({ where: { acquisitionId } }),
    db.opportunity.count({ where: { acquisitionId } }),
    db.acquisitionMember.count({ where: { acquisitionId } }),
  ]);
  return { documents, facts, risks, activities, opportunities, members };
}

/**
 * Permanently delete an acquisition and everything in it. It can't be undone.
 * Only an Integration Manager or Portfolio Director of the acquisition can do it, and only after typing its code name.
 * The database removes every record that belongs to the acquisition (documents, facts, assessments, plans, roadmap,
 * approvals, memberships). Audit events are kept, unlinked from the deleted acquisition, and a final
 * "acquisition.deleted" event records who deleted what. Stored files are removed unless another acquisition uses
 * the same file. Decks are generated on request and never stored, so there is nothing else to remove.
 */
export async function deleteAcquisition(actorId: string, acquisitionId: string, typedCodeName: string) {
  const { acquisition } = await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  if (typedCodeName.trim() !== acquisition.codeName) throw new DeleteNotConfirmedError();

  const summary = await getDeletionSummary(actorId, acquisitionId);
  const versions = await db.documentVersion.findMany({ where: { acquisitionId }, select: { storagePath: true } });
  const storagePaths = [...new Set(versions.map((v) => v.storagePath))];

  await db.$transaction(async (tx) => {
    await requireDeletable(tx, acquisitionId);
    await tx.auditEvent.create({
      data: {
        acquisitionId,
        actorId,
        action: "acquisition.deleted",
        entityType: "Acquisition",
        entityId: acquisitionId,
        before: { codeName: acquisition.codeName, sector: acquisition.sector, stage: acquisition.stage, ...summary },
      },
    });
    await tx.acquisition.delete({ where: { id: acquisitionId } });
  });

  // Files are removed after the records, so a failure here can only leave an unused file behind, never a broken record.
  const stillUsed = await db.documentVersion.findMany({ where: { storagePath: { in: storagePaths } }, select: { storagePath: true } });
  const keep = new Set(stillUsed.map((v) => v.storagePath));
  for (const storagePath of storagePaths) {
    if (!keep.has(storagePath)) await deleteStoredFile(storagePath);
  }
}
