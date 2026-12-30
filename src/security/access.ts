import { db } from "@/lib/db";
import type { AcquisitionRole, Confidentiality } from "@/generated/prisma/enums";
import { NEEDS_RELEASE, stagesReached, visibleConfidentiality } from "./stage-permissions";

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

/** Roles that may open the People page and anything drawn from it (D-34). */
export const PEOPLE_ROLES: AcquisitionRole[] = ["HR_LEAD", "INTEGRATION_MANAGER", "PORTFOLIO_DIRECTOR"];

/** Roles that see the whole investment case and decisions about it: the deal team, who may read restricted papers (D-36). */
export const CASE_ROLES: AcquisitionRole[] = ["INTEGRATION_MANAGER", "PORTFOLIO_DIRECTOR", "MA_TEAM"];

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
  // Stage permissions (FR-27): some roles can only open the acquisition once a person has released their access.
  if (NEEDS_RELEASE.includes(membership.role) && !membership.accessReleasedAt) throw new AccessDeniedError();
  if (allowedRoles && !allowedRoles.includes(membership.role)) throw new AccessDeniedError();
  return membership;
}

/**
 * Access plus the document confidentiality levels this person may see now (role and deal stage, FR-27).
 * Use it wherever documents, or records drawn from documents, are listed.
 */
export async function requireAcquisitionAccessWithLevels(userId: string, acquisitionId: string, allowedRoles?: AcquisitionRole[]) {
  const membership = await requireAcquisitionAccess(userId, acquisitionId, allowedRoles);
  const levels = await visibleLevels(acquisitionId, membership.role, membership.acquisition.stage);
  return { ...membership, levels };
}

// Only functional leads depend on the stage, so the stage history is read only for them.
async function visibleLevels(acquisitionId: string, role: AcquisitionRole, stage: Parameters<typeof stagesReached>[0]): Promise<Confidentiality[]> {
  if (role !== "FUNCTIONAL_LEAD") return visibleConfidentiality(role, { spaSigned: false, completed: false });
  const recorded = await db.stageEvent.findMany({ where: { acquisitionId }, select: { stage: true } });
  return visibleConfidentiality(role, stagesReached(stage, recorded.map((r) => r.stage)));
}

/**
 * A Prisma filter for records with citations (thesis items, findings, risks, maturity ratings, obligations,
 * growth initiatives) whose every cited document is visible. Records with no citation stay visible.
 */
export function citationsVisibleTo(levels: Confidentiality[]) {
  return { citations: { none: { chunk: { version: { document: { confidentiality: { notIn: levels } } } } } } };
}

/**
 * Findings, risks, maturity ratings and obligations count as controlled information (PRD section 9): people who
 * can't see controlled documents see none of them; everyone else sees those whose cited documents they can see.
 */
export function controlledRecordsVisibleTo(levels: Confidentiality[]) {
  return levels.includes("CONTROLLED") ? citationsVisibleTo(levels) : { id: { in: [] as string[] } };
}

/** A Prisma filter for facts (and other records with evidence) whose every source document is visible. */
export function evidenceVisibleTo(levels: Confidentiality[]) {
  return { evidence: { none: { chunk: { version: { document: { confidentiality: { notIn: levels } } } } } } };
}

/** Acquisitions the user is a member of, newest first. */
export async function listAcquisitionsForUser(userId: string) {
  const memberships = await db.acquisitionMember.findMany({
    where: { userId },
    include: { acquisition: true },
    orderBy: { acquisition: { createdAt: "desc" } },
  });
  return memberships
    .filter((m) => !NEEDS_RELEASE.includes(m.role) || m.accessReleasedAt)
    .map((m) => ({ ...m.acquisition, role: m.role }));
}
