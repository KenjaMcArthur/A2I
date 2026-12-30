import { db } from "@/lib/db";
import { PEOPLE_ROLES, requireAcquisitionAccessWithLevels } from "@/security/access";

/** A People page rule was broken. Shown to the user as it is. */
export class PeopleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PeopleError";
  }
}

/**
 * Everything on the People page goes through here (D-34). Only the HR lead, Integration Manager and Portfolio
 * Director get in; anyone else gets the usual "not found".
 *
 * Each people decision has one owner: the HR lead edits. The Integration Manager stands in only while the deal has
 * no HR lead.
 */
export async function requirePeopleAccess(userId: string, acquisitionId: string) {
  const membership = await requireAcquisitionAccessWithLevels(userId, acquisitionId, PEOPLE_ROLES);
  const hrLeads = await db.acquisitionMember.count({ where: { acquisitionId, role: "HR_LEAD" } });
  return {
    ...membership,
    hasHrLead: hrLeads > 0,
    canEdit: membership.role === "HR_LEAD" || (membership.role === "INTEGRATION_MANAGER" && hrLeads === 0),
    /** Drafts messages, describes changes and answers check-ins. */
    canDescribeChange: membership.role === "INTEGRATION_MANAGER",
    canApproveRetention: membership.role === "PORTFOLIO_DIRECTOR",
  };
}

export async function requirePeopleEditor(userId: string, acquisitionId: string) {
  const access = await requirePeopleAccess(userId, acquisitionId);
  if (!access.canEdit) {
    throw new PeopleError(access.role === "INTEGRATION_MANAGER" ? "This deal has an HR lead, who makes changes here." : "Only the HR lead can change this.");
  }
  return access;
}
