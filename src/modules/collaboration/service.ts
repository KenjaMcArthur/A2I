import { db } from "@/lib/db";
import type { AcquisitionRole, Confidentiality } from "@/generated/prisma/enums";
import { EDITOR_ROLES, requireAcquisitionAccess, requireAcquisitionAccessWithLevels } from "@/security/access";
import { backupReminder } from "@/modules/backup/settings";
import { dayToDate, endDay } from "@/modules/planning/dependencies";
import { isResolved } from "@/modules/planning/readiness";
import { NEEDS_RELEASE, stagesReached, visibleConfidentiality } from "@/security/stage-permissions";
import { CASE_HREF, getCaseWork } from "@/modules/investment-case/queries";
import { reviewLabel } from "@/modules/investment-case/reviews";
import { getPeopleActions } from "@/modules/people/queries";
import { findRecord, recordHref, RECORD_TYPES, type RecordSummary, type RecordType } from "./records";

/**
 * Comments, @mentions and review requests on records (PRD FR-14), and the notifications they create.
 * Notifications stay inside A2IK (decision D-17): nothing is emailed or sent anywhere else.
 */

export class CollaborationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CollaborationError";
  }
}

const MAX_BODY = 2000;
/** Viewers read; everyone else on the team can comment and ask for reviews. */
const CAN_COLLABORATE: AcquisitionRole[] = ["INTEGRATION_MANAGER", "PORTFOLIO_DIRECTOR", "MA_TEAM", "FUNCTIONAL_LEAD", "ACQUIRED_LEADERSHIP", "HR_LEAD"];

async function visibleRecord(actorId: string, acquisitionId: string, type: RecordType, id: string) {
  const access = await requireAcquisitionAccessWithLevels(actorId, acquisitionId);
  const record = await findRecord(acquisitionId, type, id, access.levels);
  if (!record) throw new CollaborationError("Record not found.");
  return { access, record };
}

/** Members who can open the acquisition and see this record (for mentions and review requests). */
async function membersWhoCanSee(acquisitionId: string, record: RecordSummary) {
  const [members, acquisition, recorded] = await Promise.all([
    db.acquisitionMember.findMany({ where: { acquisitionId }, include: { user: { select: { id: true, name: true } } }, orderBy: { createdAt: "asc" } }),
    db.acquisition.findUniqueOrThrow({ where: { id: acquisitionId } }),
    db.stageEvent.findMany({ where: { acquisitionId }, select: { stage: true } }),
  ]);
  const reached = stagesReached(acquisition.stage, recorded.map((r) => r.stage));
  const out: { id: string; name: string; role: AcquisitionRole }[] = [];
  for (const m of members) {
    if (NEEDS_RELEASE.includes(m.role) && !m.accessReleasedAt) continue;
    const levels: Confidentiality[] = visibleConfidentiality(m.role, reached);
    if (await findRecord(acquisitionId, record.type, record.id, levels)) out.push({ id: m.user.id, name: m.user.name, role: m.role });
  }
  return out;
}

/** Everything the record page shows: comments, review requests and who can be mentioned or asked. */
export async function getDiscussion(actorId: string, acquisitionId: string, type: RecordType, id: string) {
  const { access, record } = await visibleRecord(actorId, acquisitionId, type, id);
  const entityType = RECORD_TYPES[type].entityType;
  const [comments, requests, people] = await Promise.all([
    db.comment.findMany({ where: { acquisitionId, entityType, entityId: id }, include: { author: { select: { name: true } } }, orderBy: { createdAt: "asc" } }),
    db.reviewRequest.findMany({
      where: { acquisitionId, entityType, entityId: id },
      include: { requestedBy: { select: { name: true } }, assignee: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
    }),
    membersWhoCanSee(acquisitionId, record),
  ]);
  const names = new Map(people.map((p) => [p.id, p.name]));
  return {
    record,
    canCollaborate: CAN_COLLABORATE.includes(access.role),
    people: people.filter((p) => p.id !== actorId),
    comments: comments.map((c) => ({ id: c.id, body: c.body, author: c.author.name, at: c.createdAt, mentions: c.mentionIds.map((m) => names.get(m) ?? "someone") })),
    requests: requests.map((r) => ({
      id: r.id,
      requestedBy: r.requestedBy.name,
      assignee: r.assignee.name,
      isMine: r.assigneeId === actorId,
      note: r.note,
      dueOn: r.dueOn,
      status: r.status,
      doneAt: r.doneAt,
      doneNote: r.doneNote,
    })),
  };
}

export async function addComment(actorId: string, acquisitionId: string, type: RecordType, id: string, body: string, mentionIds: string[]) {
  const { access, record } = await visibleRecord(actorId, acquisitionId, type, id);
  if (!CAN_COLLABORATE.includes(access.role)) throw new CollaborationError("Viewers can read comments but not add them.");
  const text = body.trim();
  if (!text) throw new CollaborationError("Write a comment first.");
  if (text.length > MAX_BODY) throw new CollaborationError(`Keep comments under ${MAX_BODY} characters.`);
  const allowed = new Set((await membersWhoCanSee(acquisitionId, record)).map((p) => p.id));
  const mentions = [...new Set(mentionIds)].filter((m) => m !== actorId);
  // Only people who can see the record can be mentioned, so a mention never reveals it to anyone else.
  if (mentions.some((m) => !allowed.has(m))) throw new CollaborationError("You can only mention team members who can see this record.");
  const author = await db.user.findUniqueOrThrow({ where: { id: actorId }, select: { name: true } });
  await db.$transaction(async (tx) => {
    const comment = await tx.comment.create({ data: { acquisitionId, entityType: RECORD_TYPES[type].entityType, entityId: id, authorId: actorId, body: text, mentionIds: mentions } });
    for (const userId of mentions) {
      await tx.notification.create({
        data: { userId, acquisitionId, kind: "MENTION", text: `${author.name} mentioned you on ${RECORD_TYPES[type].label.toLowerCase()} "${record.title}"`, href: recordHref(acquisitionId, type, id) },
      });
    }
    await tx.auditEvent.create({ data: { acquisitionId, actorId, action: "comment.added", entityType: RECORD_TYPES[type].entityType, entityId: id, after: { commentId: comment.id, mentions: mentions.length } } });
  });
}

export async function requestReview(actorId: string, acquisitionId: string, type: RecordType, id: string, input: { assigneeId: string; dueOn: Date | null; note: string }) {
  const { access, record } = await visibleRecord(actorId, acquisitionId, type, id);
  if (!CAN_COLLABORATE.includes(access.role)) throw new CollaborationError("Viewers can't ask for reviews.");
  if (input.assigneeId === actorId) throw new CollaborationError("Ask someone else to review it.");
  const people = await membersWhoCanSee(acquisitionId, record);
  const assignee = people.find((p) => p.id === input.assigneeId);
  if (!assignee) throw new CollaborationError("Choose a team member who can see this record.");
  const note = input.note.trim().slice(0, MAX_BODY) || null;
  const requester = await db.user.findUniqueOrThrow({ where: { id: actorId }, select: { name: true } });
  await db.$transaction(async (tx) => {
    const request = await tx.reviewRequest.create({
      data: { acquisitionId, entityType: RECORD_TYPES[type].entityType, entityId: id, requestedById: actorId, assigneeId: assignee.id, dueOn: input.dueOn, note },
    });
    await tx.notification.create({
      data: { userId: assignee.id, acquisitionId, kind: "REVIEW_REQUESTED", text: `${requester.name} asked you to review ${RECORD_TYPES[type].label.toLowerCase()} "${record.title}"`, href: recordHref(acquisitionId, type, id) },
    });
    await tx.auditEvent.create({
      data: { acquisitionId, actorId, action: "review.requested", entityType: RECORD_TYPES[type].entityType, entityId: id, after: { name: assignee.name, requestId: request.id, note } },
    });
  });
  return assignee.name;
}

/** Only the person asked can mark a review request done. The requester is told. */
export async function completeReview(actorId: string, acquisitionId: string, requestId: string, doneNote: string) {
  await requireAcquisitionAccess(actorId, acquisitionId);
  const request = await db.reviewRequest.findFirst({ where: { id: requestId, acquisitionId } });
  if (!request || request.assigneeId !== actorId) throw new CollaborationError("Only the person asked can mark this review done.");
  if (request.status === "DONE") return;
  const type = (Object.keys(RECORD_TYPES) as RecordType[]).find((k) => RECORD_TYPES[k].entityType === request.entityType)!;
  const { record } = await visibleRecord(actorId, acquisitionId, type, request.entityId);
  const me = await db.user.findUniqueOrThrow({ where: { id: actorId }, select: { name: true } });
  const note = doneNote.trim().slice(0, MAX_BODY) || null;
  await db.$transaction(async (tx) => {
    await tx.reviewRequest.update({ where: { id: request.id }, data: { status: "DONE", doneAt: new Date(), doneNote: note } });
    await tx.notification.create({
      data: { userId: request.requestedById, acquisitionId, kind: "REVIEW_DONE", text: `${me.name} finished reviewing ${RECORD_TYPES[type].label.toLowerCase()} "${record.title}"`, href: recordHref(acquisitionId, type, request.entityId) },
    });
    await tx.auditEvent.create({ data: { acquisitionId, actorId, action: "review.completed", entityType: request.entityType, entityId: request.entityId, after: { requestId: request.id, note } } });
  });
}

// ---------------------------------------------------------------------------
// Notifications and My actions (FR-01 personal action centre)
// ---------------------------------------------------------------------------

/** Acquisitions this person can open now (released access, membership). */
async function openAcquisitionIds(userId: string) {
  const memberships = await db.acquisitionMember.findMany({ where: { userId }, select: { acquisitionId: true, role: true, accessReleasedAt: true } });
  return memberships.filter((m) => !NEEDS_RELEASE.includes(m.role) || m.accessReleasedAt);
}

export async function listNotifications(userId: string) {
  const open = (await openAcquisitionIds(userId)).map((m) => m.acquisitionId);
  return db.notification.findMany({
    where: { userId, acquisitionId: { in: open } },
    include: { acquisition: { select: { codeName: true } } },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
}

export async function unreadNotificationCount(userId: string) {
  const open = (await openAcquisitionIds(userId)).map((m) => m.acquisitionId);
  return db.notification.count({ where: { userId, readAt: null, acquisitionId: { in: open } } });
}

/** Marks one of the person's own notifications read and returns where it points (null if it isn't theirs). */
export async function openNotification(userId: string, notificationId: string) {
  const n = await db.notification.findFirst({ where: { id: notificationId, userId } });
  if (!n) return null;
  if (!n.readAt) await db.notification.update({ where: { id: n.id }, data: { readAt: new Date() } });
  return n.href;
}

export async function markAllNotificationsRead(userId: string) {
  await db.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
}

export type MyAction = { key: string; text: string; href: string; acquisition: string; due?: Date | null };

/**
 * Looking after what A2IK stores (D-33), for people who manage a deal: deals whose review date has arrived, archived
 * and abandoned ones included because their documents are still kept, and a backup that is overdue.
 */
async function storageActions(open: { id: string; role: AcquisitionRole }[]): Promise<MyAction[]> {
  const ids = open.filter((m) => EDITOR_ROLES.includes(m.role)).map((m) => m.id);
  if (ids.length === 0) return [];
  const now = new Date();
  const [due, lastBackup, firstDocument] = await Promise.all([
    db.acquisition.findMany({ where: { id: { in: ids }, reviewOn: { lte: now } }, select: { id: true, codeName: true, reviewOn: true }, orderBy: { reviewOn: "asc" } }),
    db.auditEvent.findFirst({ where: { action: "backup.created" }, orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
    db.document.findFirst({ orderBy: { createdAt: "asc" }, select: { createdAt: true } }),
  ]);
  const actions: MyAction[] = due.map((a) => ({
    key: `retention-${a.id}`,
    text: "Decide whether to keep, archive or delete this deal",
    href: `/acquisitions/${a.id}/retention`,
    acquisition: a.codeName,
    due: a.reviewOn,
  }));
  const reminder = backupReminder(lastBackup?.createdAt ?? null, firstDocument?.createdAt ?? null, now);
  if (reminder) actions.push({ key: "backup", text: reminder, href: "/settings", acquisition: "All deals" });
  return actions;
}

/**
 * The person's own to-do list across acquisitions: reviews they were asked for, work assigned to them, facts waiting for an editor,
 * and approvals only a Portfolio Director can give.
 */
export async function getMyActions(userId: string): Promise<MyAction[]> {
  const open = (await openAcquisitionIds(userId)).map((m) => ({ id: m.acquisitionId, role: m.role }));
  if (open.length === 0) return [];
  const actions = await storageActions(open);
  // An abandoned or archived deal asks nothing more of anyone, so its leftover proposals aren't listed.
  const live = await db.acquisition.findMany({
    where: { id: { in: open.map((m) => m.id) }, stage: { notIn: ["ABANDONED", "ARCHIVED"] } },
    select: { id: true, codeName: true, stage: true, expectedCompletion: true },
  });
  const acquisitions = new Map(live.map((a) => [a.id, a.codeName]));
  const memberships = open.filter((m) => acquisitions.has(m.id));
  if (memberships.length === 0) return actions;
  const ids = memberships.map((m) => m.id);

  const reviews = await db.reviewRequest.findMany({
    where: { assigneeId: userId, status: "OPEN", acquisitionId: { in: ids } },
    include: { requestedBy: { select: { name: true } } },
    orderBy: [{ dueOn: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
  });
  for (const r of reviews) {
    const type = (Object.keys(RECORD_TYPES) as RecordType[]).find((k) => RECORD_TYPES[k].entityType === r.entityType)!;
    actions.push({
      key: `review-${r.id}`,
      text: `Review a ${RECORD_TYPES[type].label.toLowerCase()} for ${r.requestedBy.name}`,
      href: recordHref(r.acquisitionId, type, r.entityId),
      acquisition: acquisitions.get(r.acquisitionId) ?? "",
      due: r.dueOn,
    });
  }

  // Plan activities and Day 1 items assigned to this person (deal board, D-31): one line per deal, linking to them.
  for (const a of live.filter((x) => x.stage !== "ON_HOLD")) {
    const [activities, items] = await Promise.all([
      db.activity.findMany({ where: { acquisitionId: a.id, ownerId: userId, removed: false, progress: { not: "DONE" } }, select: { id: true, startDay: true, durationDays: true } }),
      db.readinessItem.findMany({ where: { acquisitionId: a.id, ownerId: userId } }),
    ]);
    const days = [...activities.map(endDay), ...items.filter((i) => !isResolved(i)).map((i) => i.dueDay)];
    if (days.length === 0) continue;
    actions.push({
      key: `assigned-${a.id}`,
      text: `Finish ${days.length} ${days.length === 1 ? "piece" : "pieces"} of work assigned to you`,
      href: `/acquisitions/${a.id}?view=board&mine=1`,
      acquisition: a.codeName,
      due: a.expectedCompletion ? dayToDate(a.expectedCompletion, Math.min(...days)) : null,
    });
  }

  for (const m of memberships) {
    actions.push(...(await getPeopleActions(userId, m.id)).map((a) => ({ ...a, acquisition: acquisitions.get(m.id) ?? "" })));
    if (EDITOR_ROLES.includes(m.role)) {
      const facts = await db.fact.count({ where: { acquisitionId: m.id, status: "PROPOSED" } });
      if (facts > 0) actions.push({ key: `facts-${m.id}`, text: `${facts} ${facts === 1 ? "fact waits" : "facts wait"} for review`, href: `/acquisitions/${m.id}/documents`, acquisition: acquisitions.get(m.id) ?? "" });
    }
    const investmentCase = { href: CASE_HREF(m.id), acquisition: acquisitions.get(m.id) ?? "" };
    const c = EDITOR_ROLES.includes(m.role) ? await getCaseWork(userId, m.id) : null;
    if (c?.review) actions.push({ key: `case-review-${c.review.day}-${m.id}`, text: `Enter figures for the ${reviewLabel(c.review.day)} review of the investment case`, ...investmentCase, due: c.review.due });
    if (m.role === "PORTFOLIO_DIRECTOR") {
      if (c?.readyToLock) actions.push({ key: `case-lock-${m.id}`, text: "Lock the investment case", ...investmentCase });
      if (c?.toDecide) actions.push({ key: `case-drift-${m.id}`, text: `${c.toDecide} ${c.toDecide === 1 ? "point" : "points"} away from the investment case ${c.toDecide === 1 ? "waits" : "wait"} for your decision`, ...investmentCase });
      const [mandate, tom, opportunities] = await Promise.all([
        db.mandateItem.count({ where: { acquisitionId: m.id, status: "PROPOSED" } }),
        db.tomDecision.count({ where: { acquisitionId: m.id, status: "PROPOSED" } }),
        db.opportunity.count({ where: { acquisitionId: m.id, status: "PROPOSED" } }),
      ]);
      if (mandate + tom > 0) actions.push({ key: `mandate-${m.id}`, text: `${mandate + tom} mandate or operating model ${mandate + tom === 1 ? "item waits" : "items wait"} for your approval`, href: `/acquisitions/${m.id}/integration?tab=mandate`, acquisition: acquisitions.get(m.id) ?? "" });
      if (opportunities > 0) actions.push({ key: `opps-${m.id}`, text: `${opportunities} growth ${opportunities === 1 ? "initiative waits" : "initiatives wait"} for your approval`, href: `/acquisitions/${m.id}/value-creation?tab=opportunities`, acquisition: acquisitions.get(m.id) ?? "" });
    }
  }
  return actions;
}
