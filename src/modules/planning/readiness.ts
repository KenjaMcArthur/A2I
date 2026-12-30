import readinessJson from "../../../library/integration/day1-readiness.v1.json";
import { db } from "@/lib/db";
import type { ReadinessStatus } from "@/generated/prisma/enums";
import { EDITOR_ROLES, requireAcquisitionAccess } from "@/security/access";
import { PlanningError } from "./errors";
import { requireMayMove } from "./owners";
import { refuseIfPaused } from "./paused";

/**
 * Day 1 readiness (FR-22): a checklist of what must be in place on completion day, with an owner, deadline,
 * evidence, contingency and escalation for each item. Unresolved critical items block internal sign-off only
 * (the approval gates); they never block anything else. Internal readiness is not legal authorisation to close.
 */
export const READINESS_VERSION: string = readinessJson.version;
export const READINESS_LIBRARY = readinessJson.items as { key: string; category: string; critical: boolean; dueDay: number; ownerRole: string; title: string }[];

export const READINESS_STATUSES: { key: ReadinessStatus; label: string }[] = [
  { key: "UNKNOWN", label: "Unknown" },
  { key: "NOT_STARTED", label: "Not started" },
  { key: "IN_PROGRESS", label: "In progress" },
  { key: "READY", label: "Ready" },
  { key: "BLOCKED", label: "Blocked" },
  { key: "NOT_APPLICABLE", label: "Not applicable" },
];

type ItemLike = { critical: boolean; status: ReadinessStatus; ownerRole: string | null; evidence: string | null; escalation: string | null };

/** A critical item is resolved when it is ready with evidence, or not applicable (which needs a reason). */
export function isResolved(item: ItemLike): boolean {
  return item.status === "NOT_APPLICABLE" || (item.status === "READY" && (!item.critical || Boolean(item.evidence?.trim())));
}

/** What a critical item still lacks (PRD: owner, deadline, evidence and escalation). The deadline is always set. */
export function criticalGaps(item: ItemLike): string[] {
  if (!item.critical || item.status === "NOT_APPLICABLE") return [];
  const gaps: string[] = [];
  if (!item.ownerRole?.trim()) gaps.push("owner");
  if (!item.escalation?.trim()) gaps.push("escalation route");
  if (!item.evidence?.trim()) gaps.push("evidence");
  return gaps;
}

/** Readiness summary, worked out by code: items ready or not applicable out of all items, rounded down. */
export function readinessSummary(items: ItemLike[]) {
  const resolved = items.filter(isResolved).length;
  const critical = items.filter((i) => i.critical);
  const criticalOpen = critical.filter((i) => !isResolved(i));
  return {
    total: items.length,
    resolved,
    percent: items.length === 0 ? null : Math.floor((resolved / items.length) * 100),
    critical: critical.length,
    criticalOpen: criticalOpen.length,
    blocked: items.filter((i) => i.status === "BLOCKED").length,
  };
}

async function audit(acquisitionId: string, actorId: string, action: string, entityId: string, before?: object, after?: object) {
  await db.auditEvent.create({ data: { acquisitionId, actorId, action, entityType: "ReadinessItem", entityId, before, after } });
}

/** Copy the starter checklist into the acquisition. Items already there are left alone. */
export async function startReadinessChecklist(actorId: string, acquisitionId: string) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  const result = await db.readinessItem.createMany({
    data: READINESS_LIBRARY.map((i) => ({ acquisitionId, libraryKey: i.key, category: i.category, title: i.title, critical: i.critical, dueDay: i.dueDay, ownerRole: i.ownerRole })),
    skipDuplicates: true,
  });
  await db.auditEvent.create({ data: { acquisitionId, actorId, action: "readiness.started", entityType: "Acquisition", entityId: acquisitionId, after: { added: result.count, library: READINESS_VERSION } } });
  return result.count;
}

export type ReadinessUpdate = {
  status: ReadinessStatus;
  ownerRole: string | null;
  dueDay: number;
  evidence: string | null;
  contingency: string | null;
  escalation: string | null;
  statusReason: string | null;
};

export async function updateReadinessItem(actorId: string, acquisitionId: string, id: string, input: ReadinessUpdate) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  await saveReadinessItem(actorId, acquisitionId, id, input);
}

/** The rules of a Day 1 item, shared by the full form and the deal board. The caller has checked the person's role. */
async function saveReadinessItem(actorId: string, acquisitionId: string, id: string, input: ReadinessUpdate) {
  const item = await db.readinessItem.findFirst({ where: { id, acquisitionId } });
  if (!item) throw new PlanningError("Readiness item not found.");
  if (!READINESS_STATUSES.some((s) => s.key === input.status)) throw new PlanningError("Choose a status.");
  if (!Number.isInteger(input.dueDay) || input.dueDay < -90 || input.dueDay > 30) throw new PlanningError("The deadline must be from 90 days before to 30 days after completion.");
  const clean = (v: string | null) => v?.trim().slice(0, 1000) || null;
  const data = {
    status: input.status,
    ownerRole: clean(input.ownerRole),
    dueDay: input.dueDay,
    evidence: clean(input.evidence),
    contingency: clean(input.contingency),
    escalation: clean(input.escalation),
    statusReason: clean(input.statusReason),
  };
  if (data.status === "NOT_APPLICABLE" && !data.statusReason) throw new PlanningError("Say why this item is not applicable.");
  if (data.status === "BLOCKED" && !data.statusReason) throw new PlanningError("Say what is blocking this item.");
  if (data.status === "READY" && item.critical && !data.evidence) throw new PlanningError("A critical item needs evidence before it can be marked ready.");
  await db.readinessItem.update({ where: { id }, data: { ...data, updatedById: actorId } });
  await audit(acquisitionId, actorId, "readiness.updated", id, { status: item.status, evidence: item.evidence, ownerRole: item.ownerRole }, data);
}

export async function getReadiness(actorId: string, acquisitionId: string) {
  await requireAcquisitionAccess(actorId, acquisitionId);
  const items = await db.readinessItem.findMany({ where: { acquisitionId }, include: { owner: { select: { name: true } } }, orderBy: [{ dueDay: "asc" }, { libraryKey: "asc" }] });
  return {
    items: items.map((i) => ({ ...i, resolved: isResolved(i), gaps: criticalGaps(i) })),
    summary: readinessSummary(items),
  };
}

/** The statuses a Day 1 item can be moved to from the deal board. "Not applicable" needs the full form. */
export const MOVABLE_READINESS: ReadinessStatus[] = ["NOT_STARTED", "IN_PROGRESS", "BLOCKED", "READY"];

/**
 * Move a Day 1 item from the deal board (D-31): only its status and reason change, and every rule of the full form
 * still applies (a critical item needs evidence before it is ready; a blocked item needs a reason).
 */
export async function moveReadinessItem(actorId: string, acquisitionId: string, id: string, input: { status: ReadinessStatus; note: string }) {
  const { acquisition, role } = await requireAcquisitionAccess(actorId, acquisitionId);
  const item = await db.readinessItem.findFirst({ where: { id, acquisitionId } });
  requireMayMove(role, actorId, item?.ownerId ?? null);
  refuseIfPaused(acquisition.stage);
  if (!MOVABLE_READINESS.includes(input.status)) throw new PlanningError("Choose where the item has got to.");
  if (!item) throw new PlanningError("Readiness item not found.");
  if (input.status === "READY" && item.critical && !item.evidence?.trim()) {
    throw new PlanningError("This item is critical, so it needs evidence before it is ready. An Integration Manager or Portfolio Director adds it on the Day 1 readiness page.");
  }
  await saveReadinessItem(actorId, acquisitionId, id, {
    status: input.status,
    ownerRole: item.ownerRole,
    dueDay: item.dueDay,
    evidence: item.evidence,
    contingency: item.contingency,
    escalation: item.escalation,
    statusReason: input.note,
  });
}
