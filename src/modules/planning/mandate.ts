import { db } from "@/lib/db";
import type { AcquisitionRole } from "@/generated/prisma/enums";
import { isWorkstream } from "@/modules/assessment/library";
import { EDITOR_ROLES, requireAcquisitionAccess } from "@/security/access";
import { PlanningError } from "./errors";
import { MANDATE_LIBRARY, TOM_APPROACHES } from "./library";

/**
 * The integration mandate (FR-09) and target operating model decisions (FR-19).
 * Integration Managers and Portfolio Directors propose and edit; only a Portfolio Director approves or rejects.
 * Nothing here is written by AI. Every change writes an AuditEvent.
 */
const APPROVER_ROLES: AcquisitionRole[] = ["PORTFOLIO_DIRECTOR"];

async function audit(acquisitionId: string, actorId: string, action: string, entityType: string, entityId: string, before?: object, after?: object) {
  await db.auditEvent.create({ data: { acquisitionId, actorId, action, entityType, entityId, before, after } });
}

function requireText(value: string, what: string, max = 1000): string {
  const t = value.trim();
  if (!t) throw new PlanningError(`${what} can't be empty.`);
  if (t.length > max) throw new PlanningError(`${what} is too long (at most ${max} characters).`);
  return t;
}

function requireWorkstream(key: string) {
  if (!isWorkstream(key)) throw new PlanningError("Choose a workstream from the list.");
}

// --- Mandate -------------------------------------------------------------------------------------------------

/** Copy starter items from the library as proposals. Items already on the mandate (and not rejected) are skipped. */
export async function addMandateFromLibrary(actorId: string, acquisitionId: string, keys: string[]) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  const existing = await db.mandateItem.findMany({ where: { acquisitionId, status: { not: "REJECTED" }, libraryKey: { not: null } }, select: { libraryKey: true } });
  const have = new Set(existing.map((e) => e.libraryKey));
  const toAdd = MANDATE_LIBRARY.filter((m) => keys.includes(m.key) && !have.has(m.key));
  for (const m of toAdd) {
    const item = await db.mandateItem.create({ data: { acquisitionId, libraryKey: m.key, kind: m.kind, workstream: m.workstream, text: m.text, createdById: actorId } });
    await audit(acquisitionId, actorId, "mandate.proposed", "MandateItem", item.id, undefined, { libraryKey: m.key, text: m.text });
  }
  return toAdd.length;
}

export type MandateInput = { kind: "MANDATORY" | "EXPECTATION"; workstream: string; text: string };

export async function addMandateItem(actorId: string, acquisitionId: string, input: MandateInput) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  requireWorkstream(input.workstream);
  if (input.kind !== "MANDATORY" && input.kind !== "EXPECTATION") throw new PlanningError("Choose mandatory or expectation.");
  const item = await db.mandateItem.create({
    data: { acquisitionId, kind: input.kind, workstream: input.workstream, text: requireText(input.text, "The mandate text"), createdById: actorId },
  });
  await audit(acquisitionId, actorId, "mandate.proposed", "MandateItem", item.id, undefined, { text: item.text });
  return item;
}

/** Edit a proposed item. An approved item is changed by proposing a new one, so approvals stay meaningful. */
export async function editMandateItem(actorId: string, acquisitionId: string, id: string, input: MandateInput) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  requireWorkstream(input.workstream);
  const item = await db.mandateItem.findFirst({ where: { id, acquisitionId } });
  if (!item) throw new PlanningError("Mandate item not found.");
  if (item.status !== "PROPOSED") throw new PlanningError("Only proposed items can be edited. Propose a new item instead.");
  const text = requireText(input.text, "The mandate text");
  await db.mandateItem.update({ where: { id }, data: { kind: input.kind, workstream: input.workstream, text } });
  await audit(acquisitionId, actorId, "mandate.edited", "MandateItem", id, { kind: item.kind, workstream: item.workstream, text: item.text }, { kind: input.kind, workstream: input.workstream, text });
}

export async function decideMandateItem(actorId: string, acquisitionId: string, id: string, decision: "APPROVED" | "REJECTED", reason?: string) {
  await requireAcquisitionAccess(actorId, acquisitionId, APPROVER_ROLES);
  const item = await db.mandateItem.findFirst({ where: { id, acquisitionId } });
  if (!item) throw new PlanningError("Mandate item not found.");
  if (item.status !== "PROPOSED") throw new PlanningError("This item has already been decided.");
  if (decision === "REJECTED" && !reason?.trim()) throw new PlanningError("Give a reason for rejecting.");
  await db.mandateItem.update({ where: { id }, data: { status: decision, reviewedById: actorId, reviewedAt: new Date() } });
  await audit(acquisitionId, actorId, decision === "APPROVED" ? "mandate.approved" : "mandate.rejected", "MandateItem", id, undefined, reason ? { reason: reason.slice(0, 1000) } : undefined);
}

// --- Target operating model ----------------------------------------------------------------------------------

export type TomInput = { workstream: string; approach: "RETAIN" | "ASSESS" | "ALIGN" | "DEVELOP"; decisionRights: string; reportingLine: string; rationale: string };

/**
 * Propose the operating model for one function. If a proposal for that function is already waiting, it is
 * replaced (edited); an approved decision stays in force until the new one is approved.
 */
export async function proposeTomDecision(actorId: string, acquisitionId: string, input: TomInput) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  requireWorkstream(input.workstream);
  if (!TOM_APPROACHES.some((a) => a.key === input.approach)) throw new PlanningError("Choose an operating model approach.");
  const data = {
    approach: input.approach,
    decisionRights: requireText(input.decisionRights, "Decision rights"),
    reportingLine: requireText(input.reportingLine, "Reporting line", 300),
    rationale: requireText(input.rationale, "The rationale"),
  };
  const waiting = await db.tomDecision.findFirst({ where: { acquisitionId, workstream: input.workstream, status: "PROPOSED" } });
  if (waiting) {
    await db.tomDecision.update({ where: { id: waiting.id }, data });
    await audit(acquisitionId, actorId, "tom.edited", "TomDecision", waiting.id, { approach: waiting.approach, decisionRights: waiting.decisionRights, reportingLine: waiting.reportingLine, rationale: waiting.rationale }, data);
    return waiting.id;
  }
  const created = await db.tomDecision.create({ data: { acquisitionId, workstream: input.workstream, createdById: actorId, ...data } });
  await audit(acquisitionId, actorId, "tom.proposed", "TomDecision", created.id, undefined, { workstream: input.workstream, ...data });
  return created.id;
}

export async function decideTomDecision(actorId: string, acquisitionId: string, id: string, decision: "APPROVED" | "REJECTED", reason?: string) {
  await requireAcquisitionAccess(actorId, acquisitionId, APPROVER_ROLES);
  const tom = await db.tomDecision.findFirst({ where: { id, acquisitionId } });
  if (!tom) throw new PlanningError("Operating model decision not found.");
  if (tom.status !== "PROPOSED") throw new PlanningError("This decision has already been made.");
  if (decision === "REJECTED" && !reason?.trim()) throw new PlanningError("Give a reason for rejecting.");
  await db.$transaction([
    // A newly approved decision replaces the one in force for the same function.
    ...(decision === "APPROVED"
      ? [db.tomDecision.updateMany({ where: { acquisitionId, workstream: tom.workstream, status: "APPROVED" }, data: { status: "SUPERSEDED" } })]
      : []),
    db.tomDecision.update({ where: { id }, data: { status: decision, reviewedById: actorId, reviewedAt: new Date() } }),
  ]);
  await audit(acquisitionId, actorId, decision === "APPROVED" ? "tom.approved" : "tom.rejected", "TomDecision", id, undefined, reason ? { reason: reason.slice(0, 1000) } : { approach: tom.approach });
}
