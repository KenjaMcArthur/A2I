import { db } from "@/lib/db";
import { CASE_ROLES, PEOPLE_ROLES, requireAcquisitionAccess } from "@/security/access";
import { RECORD_TYPES, type RecordType } from "@/modules/collaboration/records";

/**
 * Decision register and version history (PRD FR-15). Both are read from the audit trail, which every approval,
 * edit, rejection and permission change already writes, so nothing here can drift from what really happened.
 */

export const DECISION_KINDS = ["Approval", "Rejection", "Risk acceptance", "Permission", "Other decision"] as const;
export type DecisionKind = (typeof DECISION_KINDS)[number];

const OTHER_DECISIONS = new Set([
  "opportunity.overlap_decided",
  "plan.date_change_accepted",
  "plan.date_change_rejected",
  "deal.stage_recorded",
  "envelope.contingency_set",
  "acquisition.completion_date_set",
  "document.deleted",
  "retention.kept",
  "retention.deletion_blocked",
  "retention.deletion_allowed",
  "key_role.updated",
  "employment_check.answer_recorded",
  "employment_check.reopened",
  "message.checked",
  "message.returned",
  "message.shared",
  "message.sharing_stopped",
  "change.rated",
  "case.locked",
  "case.checked",
  "drift.decided",
]);

/** Which kind of decision an audit action is, or null for routine activity (uploads, sign-ins, proposals). */
export function decisionKind(action: string): DecisionKind | null {
  if (action === "risk.accepted") return "Risk acceptance";
  if (action.startsWith("member.") || action === "document.confidentiality_changed") return "Permission";
  if (/\.(approved|edited_and_approved|validated|acknowledged|accepted)$/.test(action) && action !== "plan.date_change_accepted") return "Approval";
  if (action.endsWith(".rejected") && action !== "plan.date_change_rejected") return "Rejection";
  if (OTHER_DECISIONS.has(action)) return "Other decision";
  return null;
}

/** "fact.edited_and_approved" → "Fact edited and approved". */
export function actionLabel(action: string): string {
  const [thing, verb] = action.split(".");
  const words = `${thing.replace(/_/g, " ")} ${(verb ?? "").replace(/_/g, " ")}`.trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** A short plain description from the audit event's before/after record: the name, title, reason or note it holds. */
export function eventDetail(before: unknown, after: unknown): string {
  const pick = (v: unknown, keys: string[]) => {
    if (!v || typeof v !== "object") return undefined;
    for (const k of keys) {
      const x = (v as Record<string, unknown>)[k];
      if (typeof x === "string" && x.trim()) return x.trim();
      if (typeof x === "number") return String(x);
    }
    return undefined;
  };
  const parts: string[] = [];
  const subject = pick(after, ["name", "title", "valueText", "label"]) ?? pick(before, ["name", "title", "valueText", "label"]);
  if (subject) parts.push(subject);
  const was = pick(before, ["role", "confidentiality", "status"]);
  const now = pick(after, ["role", "confidentiality", "status"]);
  if (was && now && was !== now) parts.push(`${was} → ${now}`);
  else if (now && !was) parts.push(now);
  const why = pick(after, ["reason", "note", "comment"]) ?? pick(before, ["reason", "note"]);
  if (why) parts.push(`Reason: ${why}`);
  return parts.join(" · ");
}

const DECISION_FILTER = {
  OR: [
    { action: { endsWith: ".approved" } },
    { action: { endsWith: ".validated" } },
    { action: { endsWith: ".acknowledged" } },
    { action: { endsWith: ".accepted" } },
    { action: { endsWith: ".rejected" } },
    { action: { startsWith: "member." } },
    { action: "document.confidentiality_changed" },
    { action: { in: [...OTHER_DECISIONS] } },
  ],
};

/** Records that live on the People page. Their decisions are left out for anyone who can't open it (D-34). */
const PEOPLE_ENTITIES = ["KeyRole", "RetentionPackage", "EmploymentCheck", "CommsMessage", "ChangeImpact", "StaffCheckIn"];

/** The investment case comes from an investment paper, so its decisions are left out for anyone outside the deal team (D-36). */
const CASE_ENTITIES = ["CaseVersion", "CaseCheck", "CaseReading", "DriftDecision"];

export type DecisionRow = { id: string; at: Date; kind: DecisionKind; action: string; label: string; detail: string; who: string; whoId: string; entityType: string; entityId: string };

/** Every decision on the acquisition, newest first, optionally filtered by kind and by who made it. */
export async function getDecisionRegister(actorId: string, acquisitionId: string, filter: { kind?: string; who?: string } = {}) {
  const { role } = await requireAcquisitionAccess(actorId, acquisitionId);
  const hidden = [...(PEOPLE_ROLES.includes(role) ? [] : PEOPLE_ENTITIES), ...(CASE_ROLES.includes(role) ? [] : CASE_ENTITIES)];
  const events = await db.auditEvent.findMany({
    where: { acquisitionId, ...DECISION_FILTER, entityType: { notIn: hidden }, ...(filter.who ? { actorId: filter.who } : {}) },
    include: { actor: { select: { id: true, name: true } } },
    orderBy: { createdAt: "desc" },
  });
  const rows: DecisionRow[] = [];
  for (const e of events) {
    const kind = decisionKind(e.action);
    if (!kind || (filter.kind && filter.kind !== kind)) continue;
    rows.push({
      id: e.id,
      at: e.createdAt,
      kind,
      action: e.action,
      label: actionLabel(e.action),
      detail: eventDetail(e.before, e.after),
      who: e.actor.name,
      whoId: e.actor.id,
      entityType: e.entityType,
      entityId: e.entityId,
    });
  }
  const people = [...new Map(events.map((e) => [e.actor.id, e.actor.name])).entries()].map(([id, name]) => ({ id, name }));
  return { rows, people };
}

/** The register as CSV text (comma-separated, quoted), for download. */
export function registerCsv(rows: DecisionRow[]): string {
  const quote = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const lines = [["When (UTC)", "Kind", "Decision", "Details", "By"].map(quote).join(",")];
  for (const r of rows) lines.push([r.at.toISOString(), r.kind, r.label, r.detail, r.who].map((v) => quote(v)).join(","));
  return lines.join("\r\n") + "\r\n";
}

/** Every recorded change to one record, oldest first. The caller has already checked the record is visible. */
export async function getRecordHistory(acquisitionId: string, type: RecordType, entityId: string) {
  const events = await db.auditEvent.findMany({
    where: { acquisitionId, entityType: RECORD_TYPES[type].entityType, entityId },
    include: { actor: { select: { name: true } } },
    orderBy: { createdAt: "asc" },
  });
  const rows = events.map((e) => ({ id: e.id, at: e.createdAt, label: actionLabel(e.action), detail: eventDetail(e.before, e.after), who: e.actor.name }));
  // Facts are proposed in bulk by an extraction run (one audit event for the run), so add the proposal itself.
  if (type === "fact") {
    const fact = await db.fact.findFirst({ where: { id: entityId, acquisitionId }, include: { extractionRun: { include: { startedBy: { select: { name: true } } } } } });
    if (fact) {
      rows.unshift({
        id: `proposed-${fact.id}`,
        at: fact.createdAt,
        label: fact.extractionRun ? "Fact proposed by extraction" : "Fact proposed",
        detail: fact.valueText,
        who: fact.extractionRun?.startedBy.name ?? "",
      });
    }
  }
  return rows;
}
