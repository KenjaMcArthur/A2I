import { db } from "@/lib/db";
import { requireAcquisitionAccess } from "@/security/access";

/** Every fact extracted from one document version, newest status included, with its evidence. */
export async function listFactsForVersion(actorId: string, acquisitionId: string, versionId: string) {
  await requireAcquisitionAccess(actorId, acquisitionId);
  return db.fact.findMany({
    where: { acquisitionId, evidence: { some: { chunk: { versionId } } } },
    orderBy: [{ createdAt: "asc" }],
    include: {
      evidence: { include: { chunk: { select: { index: true, locator: true } } } },
      reviews: { orderBy: { createdAt: "desc" }, take: 1, include: { reviewer: { select: { name: true } } } },
    },
  });
}

export type VersionFact = Awaited<ReturnType<typeof listFactsForVersion>>[number];
