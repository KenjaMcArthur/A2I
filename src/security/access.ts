import { db } from "@/lib/db";
import type { AcquisitionRole } from "@/generated/prisma/enums";

/**
 * Acquisition-level access control.
 *
 * Rule: every read or write of acquisition data goes through these helpers.
 * A user can only see an acquisition they are a member of. We return the same
 * error whether the acquisition doesn't exist or the user isn't a member, so the
 * app never reveals that a deal exists to someone who can't see it.
 */
export class AccessDeniedError extends Error {
  constructor() {
    super("Acquisition not found or access denied.");
    this.name = "AccessDeniedError";
  }
}

/** Roles allowed to change acquisition data (approvals come in milestone 1). */
export const EDITOR_ROLES: AcquisitionRole[] = ["INTEGRATION_MANAGER", "PORTFOLIO_DIRECTOR"];

export async function requireAcquisitionAccess(
  userId: string,
  acquisitionId: string,
  allowedRoles?: AcquisitionRole[],
) {
  const membership = await db.acquisitionMember.findUnique({
    where: { acquisitionId_userId: { acquisitionId, userId } },
    include: { acquisition: true },
  });
  if (!membership) throw new AccessDeniedError();
  if (allowedRoles && !allowedRoles.includes(membership.role)) throw new AccessDeniedError();
  return membership;
}

/** Acquisitions the user is a member of, newest first. */
export async function listAcquisitionsForUser(userId: string) {
  const memberships = await db.acquisitionMember.findMany({
    where: { userId },
    include: { acquisition: true },
    orderBy: { acquisition: { createdAt: "desc" } },
  });
  return memberships.map((m) => ({ ...m.acquisition, role: m.role }));
}
