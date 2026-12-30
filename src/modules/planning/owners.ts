import { db } from "@/lib/db";
import type { AcquisitionRole } from "@/generated/prisma/enums";
import { AccessDeniedError, EDITOR_ROLES, requireAcquisitionAccess } from "@/security/access";
import { NEEDS_RELEASE } from "@/security/stage-permissions";
import { PlanningError } from "./errors";
import { refuseIfPaused } from "./paused";

/**
 * Named owners for plan activities and Day 1 items (deal board part 2, decision D-31). The typed job role stays as it
 * was: it is what the Portfolio Director approves. The named person is who does the work, and can change freely.
 */
export type OwnedWork = "activity" | "readiness";

/** Viewers only read, and someone whose access hasn't been released can't open the deal, so neither can own work. */
export function canOwnWork(member: { role: AcquisitionRole; accessReleasedAt: Date | null }): boolean {
  return member.role !== "VIEWER" && (!NEEDS_RELEASE.includes(member.role) || member.accessReleasedAt !== null);
}

/**
 * Who may move a piece of work: Integration Managers and Portfolio Directors move anything; a functional lead or HR lead
 * moves only what is assigned to them. Everyone else reads.
 */
export function mayMove(role: AcquisitionRole, userId: string, ownerId: string | null): boolean {
  return EDITOR_ROLES.includes(role) || ((role === "FUNCTIONAL_LEAD" || role === "HR_LEAD") && ownerId === userId);
}

export function requireMayMove(role: AcquisitionRole, userId: string, ownerId: string | null) {
  if (!mayMove(role, userId, ownerId)) throw new AccessDeniedError();
}

/** Team members who can be given work, by name. */
export async function possibleOwners(acquisitionId: string) {
  const members = await db.acquisitionMember.findMany({ where: { acquisitionId }, include: { user: { select: { id: true, name: true } } } });
  return members.filter(canOwnWork).map((m) => m.user).sort((a, b) => a.name.localeCompare(b.name, "en"));
}

/** Name the person responsible, or null for nobody. Audited. */
export async function assignOwner(actorId: string, acquisitionId: string, type: OwnedWork, id: string, ownerId: string | null) {
  const { acquisition } = await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  refuseIfPaused(acquisition.stage);
  const include = { owner: { select: { name: true } } };
  const item =
    type === "activity"
      ? await db.activity.findFirst({ where: { id, acquisitionId, removed: false }, include })
      : await db.readinessItem.findFirst({ where: { id, acquisitionId }, include });
  if (!item) throw new PlanningError(type === "activity" ? "Activity not found." : "Readiness item not found.");
  const owner = ownerId ? (await possibleOwners(acquisitionId)).find((p) => p.id === ownerId) : null;
  if (owner === undefined) throw new PlanningError("Choose a team member who can work on this deal.");
  if (item.ownerId === (owner?.id ?? null)) return;
  const change = { where: { id }, data: { ownerId: owner?.id ?? null } };
  await db.$transaction([
    type === "activity" ? db.activity.update(change) : db.readinessItem.update(change),
    db.auditEvent.create({
      data: {
        acquisitionId,
        actorId,
        action: type === "activity" ? "activity.owner_changed" : "readiness.owner_changed",
        entityType: type === "activity" ? "Activity" : "ReadinessItem",
        entityId: id,
        // "status" is the slot the history page shows as "before → after".
        before: { status: item.owner?.name ?? "Nobody" },
        after: { title: item.title, status: owner?.name ?? "Nobody" },
      },
    }),
  ]);
}

type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];

/** Someone who leaves the deal, or can no longer own work on it, stops being the named owner. */
export async function clearOwnership(tx: Tx, acquisitionId: string, userId: string) {
  const own = { where: { acquisitionId, ownerId: userId }, data: { ownerId: null } };
  await tx.activity.updateMany(own);
  await tx.readinessItem.updateMany(own);
  await tx.caseDraft.updateMany({ where: { ownerId: userId, thesisItem: { acquisitionId } }, data: { ownerId: null } });
}
