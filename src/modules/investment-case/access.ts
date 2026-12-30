import type { AcquisitionRole } from "@/generated/prisma/enums";
import { CASE_ROLES, EDITOR_ROLES, requireAcquisitionAccess } from "@/security/access";
import { pausedLabel } from "@/modules/planning/paused";

/** A rule of the investment case was broken. Shown to the user as it is. */
export class CaseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CaseError";
  }
}

const PD_ONLY: AcquisitionRole[] = ["PORTFOLIO_DIRECTOR"];

/** Changes stop while a deal is on hold, abandoned or archived, as on the deal board. */
async function requireLive(userId: string, acquisitionId: string, roles: AcquisitionRole[]) {
  const membership = await requireAcquisitionAccess(userId, acquisitionId, roles);
  const paused = pausedLabel(membership.acquisition.stage);
  if (paused) throw new CaseError(`The deal is ${paused}, so its investment case can't be changed.`);
  return membership;
}

export const requireCaseEditor = (userId: string, acquisitionId: string) => requireLive(userId, acquisitionId, EDITOR_ROLES);
export const requireCaseDirector = (userId: string, acquisitionId: string) => requireLive(userId, acquisitionId, PD_ONLY);
/** The deal team sees the whole case. Everyone else sees only the targets they own. */
export const seesWholeCase = (role: AcquisitionRole) => CASE_ROLES.includes(role);
