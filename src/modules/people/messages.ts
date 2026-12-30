import { db } from "@/lib/db";
import type { MessageAudience } from "@/generated/prisma/enums";
import { requireAcquisitionAccess } from "@/security/access";
import { PeopleError, requirePeopleAccess, requirePeopleEditor } from "./access";
import { AUDIENCES, mayApproveMessage, messageApprovers } from "./change-plan";

/**
 * The communication plan (D-34, FR-24). The Integration Manager drafts, HR checks, then a different person approves.
 * A2IK keeps the plan and never sends anything. Any edit takes back the check, the approval and the sharing.
 */
export type MessageInput = { audience: MessageAudience; title: string; body: string; likelyQuestions: string; senderRole: string; day: number };

function clean(input: MessageInput) {
  const data = {
    audience: input.audience,
    title: input.title.trim().slice(0, 200),
    body: input.body.trim().slice(0, 8000),
    likelyQuestions: input.likelyQuestions.trim().slice(0, 4000) || null,
    senderRole: input.senderRole.trim().slice(0, 200),
    day: input.day,
  };
  if (!Object.hasOwn(AUDIENCES, data.audience)) throw new PeopleError("Choose who the message is for.");
  if (!data.title || !data.body || !data.senderRole) throw new PeopleError("Give the message a title, its wording and who delivers it.");
  if (!Number.isInteger(data.day) || data.day < -180 || data.day > 180) throw new PeopleError("Enter the date as days from completion, from -180 to 180. 0 is Day 1.");
  return data;
}

async function requireDrafter(actorId: string, acquisitionId: string) {
  const access = await requirePeopleAccess(actorId, acquisitionId);
  if (!access.canDescribeChange) throw new PeopleError("Only the Integration Manager drafts messages.");
  return access;
}

async function load(acquisitionId: string, id: string) {
  const m = await db.commsMessage.findFirst({ where: { id, acquisitionId } });
  if (!m) throw new PeopleError("Message not found.");
  return m;
}

const CHANGED = "This message has changed since you opened the page. Read it again first.";
const event = (acquisitionId: string, actorId: string, action: string, id: string, m: { title: string; audience: MessageAudience; day: number }, extra: object = {}) => ({
  data: { acquisitionId, actorId, action, entityType: "CommsMessage", entityId: id, after: { title: m.title, audience: m.audience, day: m.day, ...extra } },
});

export async function addMessage(actorId: string, acquisitionId: string, input: MessageInput) {
  await requireDrafter(actorId, acquisitionId);
  const data = clean(input);
  return db.$transaction(async (tx) => {
    const m = await tx.commsMessage.create({ data: { ...data, acquisitionId, createdById: actorId } });
    await tx.auditEvent.create(event(acquisitionId, actorId, "message.drafted", m.id, m));
    return m;
  });
}

export async function editMessage(actorId: string, acquisitionId: string, id: string, version: number, input: MessageInput) {
  await requireDrafter(actorId, acquisitionId);
  const before = await load(acquisitionId, id);
  const data = clean(input);
  await db.$transaction(async (tx) => {
    const { count } = await tx.commsMessage.updateMany({
      where: { id, version },
      data: { ...data, version: { increment: 1 }, status: "DRAFT", returnNote: null, hrCheckedById: null, hrCheckedAt: null, approvedById: null, approvedAt: null, sharedAt: null },
    });
    if (count === 0) throw new PeopleError(CHANGED);
    const { title, audience, day, body, likelyQuestions, senderRole, status } = before;
    await tx.auditEvent.create({
      data: { acquisitionId, actorId, action: "message.changed", entityType: "CommsMessage", entityId: id, before: { title, audience, day, body, likelyQuestions, senderRole, status }, after: { ...data, status: "DRAFT" } },
    });
  });
}

/** The HR lead's check: pass it on for approval, or send it back with a reason. */
export async function checkMessage(actorId: string, acquisitionId: string, id: string, version: number, decision: "CHECKED" | "RETURNED", note: string) {
  await requirePeopleEditor(actorId, acquisitionId);
  const m = await load(acquisitionId, id);
  const reason = note.trim().slice(0, 1000) || null;
  if (decision === "RETURNED") return sendBack(actorId, m, version, reason, ["DRAFT"]);
  await db.$transaction(async (tx) => {
    const { count } = await tx.commsMessage.updateMany({ where: { id, version, status: "DRAFT" }, data: { status: "CHECKED", returnNote: null, hrCheckedById: actorId, hrCheckedAt: new Date() } });
    if (count === 0) throw new PeopleError(CHANGED);
    await tx.auditEvent.create(event(acquisitionId, actorId, "message.checked", id, m, { note: reason }));
  });
}

/** Approve a message HR has checked, or send it back (also after approval) with a reason. */
export async function decideMessage(actorId: string, acquisitionId: string, id: string, version: number, decision: "APPROVED" | "RETURNED", note: string) {
  const { role } = await requirePeopleAccess(actorId, acquisitionId);
  const m = await load(acquisitionId, id);
  if (!messageApprovers(m.day).includes(role)) throw new PeopleError(m.day <= 0 ? "Only the Portfolio Director approves messages up to Day 1." : "Only the Portfolio Director or Integration Manager approves messages.");
  const reason = note.trim().slice(0, 1000) || null;
  if (decision === "RETURNED") return sendBack(actorId, m, version, reason, ["CHECKED", "APPROVED"]);
  if (m.status === "DRAFT") throw new PeopleError("HR has to check this message before anyone approves it.");
  if (m.hrCheckedById === actorId) throw new PeopleError("You did the HR check, so someone else has to approve this message.");
  if (!mayApproveMessage(m, role, actorId)) throw new PeopleError("This message has already been approved.");
  await db.$transaction(async (tx) => {
    const { count } = await tx.commsMessage.updateMany({ where: { id, version, status: "CHECKED", hrCheckedById: { not: actorId } }, data: { status: "APPROVED", approvedById: actorId, approvedAt: new Date() } });
    if (count === 0) throw new PeopleError(CHANGED);
    await tx.auditEvent.create(event(acquisitionId, actorId, "message.approved", id, m, { note: reason }));
  });
}

async function sendBack(actorId: string, m: Awaited<ReturnType<typeof load>>, version: number, reason: string | null, from: ("DRAFT" | "CHECKED" | "APPROVED")[]) {
  if (!reason) throw new PeopleError("Say what needs to change.");
  await db.$transaction(async (tx) => {
    const { count } = await tx.commsMessage.updateMany({
      where: { id: m.id, version, status: { in: from } },
      data: { status: "DRAFT", returnNote: reason, hrCheckedById: null, hrCheckedAt: null, approvedById: null, approvedAt: null, sharedAt: null },
    });
    if (count === 0) throw new PeopleError(CHANGED);
    await tx.auditEvent.create(event(m.acquisitionId, actorId, "message.returned", m.id, m, { reason }));
  });
}

/** Let the acquired company's leaders read an approved message, or stop. They see it only once their access to the deal is released. */
export async function shareMessage(actorId: string, acquisitionId: string, id: string, share: boolean) {
  const { role } = await requirePeopleAccess(actorId, acquisitionId);
  if (role === "HR_LEAD") throw new PeopleError("Only the Integration Manager or Portfolio Director shares messages.");
  const m = await load(acquisitionId, id);
  await db.$transaction(async (tx) => {
    const { count } = await tx.commsMessage.updateMany({ where: { id, status: "APPROVED" }, data: { sharedAt: share ? new Date() : null } });
    if (count === 0) throw new PeopleError("Only an approved message can be shared.");
    await tx.auditEvent.create(event(acquisitionId, actorId, share ? "message.shared" : "message.sharing_stopped", id, m));
  });
}

export async function removeMessage(actorId: string, acquisitionId: string, id: string) {
  await requireDrafter(actorId, acquisitionId);
  const m = await load(acquisitionId, id);
  await db.$transaction([db.commsMessage.delete({ where: { id } }), db.auditEvent.create(event(acquisitionId, actorId, "message.removed", id, m, { body: m.body, status: m.status }))]);
}

/** Messages the acquired company's leaders deliver: approved and shared only. Their access must be released first, which the access check enforces. */
export async function getSharedMessages(userId: string, acquisitionId: string) {
  const { acquisition } = await requireAcquisitionAccess(userId, acquisitionId, ["ACQUIRED_LEADERSHIP"]);
  const messages = await db.commsMessage.findMany({
    where: { acquisitionId, status: "APPROVED", sharedAt: { not: null } },
    select: { id: true, audience: true, title: true, body: true, likelyQuestions: true, senderRole: true, day: true },
    orderBy: [{ day: "asc" }, { createdAt: "asc" }],
  });
  return { completion: acquisition.expectedCompletion, messages };
}
