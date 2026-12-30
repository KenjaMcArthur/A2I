import { db } from "@/lib/db";
import type { AcquisitionRole, Confidentiality } from "@/generated/prisma/enums";
import { EDITOR_ROLES, PEOPLE_ROLES, requireAcquisitionAccess } from "@/security/access";
import { canOwnWork, clearOwnership } from "@/modules/planning/owners";
import { canReleaseAccess, NEEDS_RELEASE, stagesReached } from "@/security/stage-permissions";

/**
 * The people on one acquisition (PRD FR-14, FR-27). Only an Integration Manager or Portfolio Director of the
 * acquisition can change the team. Every change writes an audit event; the decision register lists them.
 */

export class TeamChangeRejectedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TeamChangeRejectedError";
  }
}

type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];

async function audit(tx: Tx, acquisitionId: string, actorId: string, action: string, entityId: string, before?: object, after?: object) {
  await tx.auditEvent.create({ data: { acquisitionId, actorId, action, entityType: "AcquisitionMember", entityId, before, after } });
}

/** Members, the organisation's other users who could be added, and whether access can be released yet. */
export async function getTeam(actorId: string, acquisitionId: string) {
  const { acquisition, role } = await requireAcquisitionAccess(actorId, acquisitionId);
  const [members, recorded] = await Promise.all([
    db.acquisitionMember.findMany({
      where: { acquisitionId },
      include: { user: { select: { id: true, name: true, email: true } } },
      orderBy: { createdAt: "asc" },
    }),
    db.stageEvent.findMany({ where: { acquisitionId }, select: { stage: true } }),
  ]);
  const others = await db.user.findMany({
    where: { organisationId: acquisition.organisationId, id: { notIn: members.map((m) => m.userId) } },
    select: { id: true, name: true, email: true },
    orderBy: { name: "asc" },
  });
  const reached = stagesReached(acquisition.stage, recorded.map((r) => r.stage));
  return {
    members: members.map((m) => ({
      userId: m.userId,
      name: m.user.name,
      email: m.user.email,
      role: m.role,
      awaitingRelease: NEEDS_RELEASE.includes(m.role) && !m.accessReleasedAt,
      accessReleasedAt: m.accessReleasedAt,
    })),
    others,
    canEdit: EDITOR_ROLES.includes(role),
    canRelease: canReleaseAccess(reached),
  };
}

async function editorFor(actorId: string, acquisitionId: string) {
  return requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
}

async function integrationManagerCount(acquisitionId: string) {
  return db.acquisitionMember.count({ where: { acquisitionId, role: "INTEGRATION_MANAGER" } });
}

export async function addMember(actorId: string, acquisitionId: string, userId: string, role: AcquisitionRole) {
  const { acquisition } = await editorFor(actorId, acquisitionId);
  const user = await db.user.findFirst({ where: { id: userId, organisationId: acquisition.organisationId } });
  if (!user) throw new TeamChangeRejectedError("Choose someone from your organisation.");
  const existing = await db.acquisitionMember.findUnique({ where: { acquisitionId_userId: { acquisitionId, userId } } });
  if (existing) throw new TeamChangeRejectedError(`${user.name} is already on this acquisition.`);
  await db.$transaction(async (tx) => {
    const member = await tx.acquisitionMember.create({ data: { acquisitionId, userId, role } });
    await audit(tx, acquisitionId, actorId, "member.added", member.id, undefined, { name: user.name, role });
  });
  return user.name;
}

export async function changeRole(actorId: string, acquisitionId: string, userId: string, role: AcquisitionRole) {
  await editorFor(actorId, acquisitionId);
  const member = await db.acquisitionMember.findUnique({ where: { acquisitionId_userId: { acquisitionId, userId } }, include: { user: true } });
  if (!member) throw new TeamChangeRejectedError("That person isn't on this acquisition.");
  if (member.role === role) return member.user.name;
  if (member.role === "INTEGRATION_MANAGER" && (await integrationManagerCount(acquisitionId)) === 1)
    throw new TeamChangeRejectedError("Every acquisition needs an Integration Manager. Make someone else Integration Manager first.");
  // A new role that needs release starts unreleased, so moving someone into it never opens access on its own.
  const accessReleasedAt = NEEDS_RELEASE.includes(role) ? null : member.accessReleasedAt;
  await db.$transaction(async (tx) => {
    await tx.acquisitionMember.update({ where: { id: member.id }, data: { role, accessReleasedAt, accessReleasedById: accessReleasedAt ? member.accessReleasedById : null } });
    if (!canOwnWork({ role, accessReleasedAt })) await clearOwnership(tx, acquisitionId, userId);
    // Employment checks can only be owned by someone who can open the People page (D-34).
    if (!PEOPLE_ROLES.includes(role)) await tx.employmentCheck.updateMany({ where: { acquisitionId, ownerId: userId }, data: { ownerId: null } });
    await audit(tx, acquisitionId, actorId, "member.role_changed", member.id, { name: member.user.name, role: member.role }, { name: member.user.name, role });
  });
  return member.user.name;
}

export async function removeMember(actorId: string, acquisitionId: string, userId: string) {
  await editorFor(actorId, acquisitionId);
  const member = await db.acquisitionMember.findUnique({ where: { acquisitionId_userId: { acquisitionId, userId } }, include: { user: true } });
  if (!member) throw new TeamChangeRejectedError("That person isn't on this acquisition.");
  if (member.role === "INTEGRATION_MANAGER" && (await integrationManagerCount(acquisitionId)) === 1)
    throw new TeamChangeRejectedError("Every acquisition needs an Integration Manager. Make someone else Integration Manager first.");
  await db.$transaction(async (tx) => {
    await tx.acquisitionMember.delete({ where: { id: member.id } });
    await clearOwnership(tx, acquisitionId, userId);
    await tx.employmentCheck.updateMany({ where: { acquisitionId, ownerId: userId }, data: { ownerId: null } });
    await audit(tx, acquisitionId, actorId, "member.removed", member.id, { name: member.user.name, role: member.role });
  });
  return member.user.name;
}

/** A person releases access for someone in a NEEDS_RELEASE role, only after completion (FR-27: never automatic). */
export async function releaseAccess(actorId: string, acquisitionId: string, userId: string) {
  const { acquisition } = await editorFor(actorId, acquisitionId);
  const recorded = await db.stageEvent.findMany({ where: { acquisitionId }, select: { stage: true } });
  if (!canReleaseAccess(stagesReached(acquisition.stage, recorded.map((r) => r.stage))))
    throw new TeamChangeRejectedError("Access for acquired leadership can be released only after completion is recorded.");
  const member = await db.acquisitionMember.findUnique({ where: { acquisitionId_userId: { acquisitionId, userId } }, include: { user: true } });
  if (!member || !NEEDS_RELEASE.includes(member.role) || member.accessReleasedAt) throw new TeamChangeRejectedError("There is no access waiting to be released for that person.");
  await db.$transaction(async (tx) => {
    await tx.acquisitionMember.update({ where: { id: member.id }, data: { accessReleasedAt: new Date(), accessReleasedById: actorId } });
    await audit(tx, acquisitionId, actorId, "member.access_released", member.id, undefined, { name: member.user.name, role: member.role });
  });
  return member.user.name;
}

/** Change who may see a document (FR-03 confidentiality, used by the FR-27 stage rules). Audited. */
export async function setDocumentConfidentiality(actorId: string, acquisitionId: string, documentId: string, confidentiality: Confidentiality) {
  await editorFor(actorId, acquisitionId);
  const document = await db.document.findFirst({ where: { id: documentId, acquisitionId } });
  if (!document) throw new TeamChangeRejectedError("Document not found.");
  if (document.confidentiality === confidentiality) return;
  await db.$transaction(async (tx) => {
    await tx.document.update({ where: { id: document.id }, data: { confidentiality } });
    await tx.auditEvent.create({
      data: {
        acquisitionId,
        actorId,
        action: "document.confidentiality_changed",
        entityType: "Document",
        entityId: document.id,
        before: { title: document.title, confidentiality: document.confidentiality },
        after: { title: document.title, confidentiality },
      },
    });
  });
}
