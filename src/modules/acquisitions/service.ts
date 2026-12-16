import { db } from "@/lib/db";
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
      data: { ...input, organisationId: actor.organisationId, stage: "LOI", isSynthetic: true },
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
