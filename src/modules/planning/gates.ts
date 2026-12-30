import { createHash } from "node:crypto";
import { db } from "@/lib/db";
import type { AcquisitionRole } from "@/generated/prisma/enums";
import { impactsOf, scoreRisk } from "@/modules/assessment/scoring";
import { requireAcquisitionAccess } from "@/security/access";
import { checksApply, EMPLOYMENT_CHECKS } from "@/modules/people/library";
import { scheduleConflicts } from "./dependencies";
import { PlanningError } from "./errors";
import { pausedLabel } from "./paused";
import { isResolved } from "./readiness";
import { caseGate } from "@/modules/investment-case/queries";
import { envelopeApprovalStatus } from "@/modules/growth/economics";

/**
 * Approval gates for the 100-day plan (PRD "Approval gates", decision D-12). Each gate is checked by code from
 * the records; the Portfolio Director can approve the plan only when gates 1 to 8 pass, and gate 9 is that approval. Gate 6 (cost
 * and resource) was added in milestone 5, and gate 8 (investment case) with decision D-36.
 * Approval is tied to the plan's content: any later change to activities, dependencies or the completion date
 * means the plan must be approved again.
 */
const PD_ONLY: AcquisitionRole[] = ["PORTFOLIO_DIRECTOR"];

export type GateInputs = {
  ddStarted: boolean;
  ddCriticalOpen: string[];
  readinessStarted: boolean;
  readinessCriticalOpen: string[];
  /** UK deals only: is any employment check still without a specialist's answer? (D-34) */
  employmentChecksOpen: boolean;
  risksAwaitingReview: number;
  /** Approved risks that are High or flagged for escalation. */
  seriousRisks: { title: string; accepted: boolean; hasActivity: boolean }[];
  /** Approved thesis objectives, mandatory mandate items and mandatory validated obligations. */
  required: { kind: string; title: string; hasActivity: boolean }[];
  flaggedActivities: string[];
  activities: { ref: string; ownerRole: string | null; successCriteria: string; effortDays: number | null }[];
  /** The investment envelope (milestone 5): null = never approved; current = nothing it covers changed since. */
  envelopeApproval: { current: boolean } | null;
  completionSet: boolean;
  conflicts: number;
  dateChangeWaiting: boolean;
  approvalCurrent: boolean;
  /** The investment case (D-36). */
  investmentCase: { locked: boolean; undecided: boolean; unchecked: boolean };
};

export type Gate = { number: number; key: string; label: string; passed: boolean; problems: string[]; /** Worth knowing, but doesn't stop the gate passing. */ notes: string[] };

const list = (items: string[], max = 5) => (items.length > max ? `${items.slice(0, max).join("; ")} and ${items.length - max} more` : items.join("; "));

/** Pure function: the nine gates and what each still needs. Tested in tests/unit/planning.test.ts. */
export function evaluateGates(i: GateInputs): Gate[] {
  const g = (number: number, key: string, label: string, problems: string[], notes: string[] = []): Gate => ({ number, key, label, passed: problems.length === 0, problems, notes });
  const unhandled = i.seriousRisks.filter((r) => !r.accepted && !r.hasActivity).map((r) => r.title);
  const missing = i.required.filter((r) => !r.hasActivity).map((r) => `${r.kind}: ${r.title}`);
  const noOwner = i.activities.filter((a) => !a.ownerRole?.trim()).map((a) => a.ref);
  const noCriteria = i.activities.filter((a) => !a.successCriteria.trim()).map((a) => a.ref);
  const noEffort = i.activities.filter((a) => a.effortDays === null).map((a) => a.ref);
  return [
    g(1, "critical-gaps", "Critical gaps resolved", [
      ...(i.ddStarted ? [] : ["Due diligence questionnaires haven't been started."]),
      ...(i.ddCriticalOpen.length ? [`${i.ddCriticalOpen.length} critical due diligence question${i.ddCriticalOpen.length === 1 ? " is" : "s are"} not closed: ${list(i.ddCriticalOpen)}`] : []),
      ...(i.readinessStarted ? [] : ["The Day 1 readiness checklist hasn't been started."]),
      ...(i.readinessCriticalOpen.length ? [`${i.readinessCriticalOpen.length} critical Day 1 item${i.readinessCriticalOpen.length === 1 ? " is" : "s are"} not ready: ${list(i.readinessCriticalOpen)}`] : []),
      // Every member can read the gates, so this gives no count and no detail from the People page.
      ...(i.employmentChecksOpen ? ["The employment checks aren't finished. The HR lead has the details."] : []),
    ]),
    g(2, "risks", "Risks mitigated or accepted", [
      ...(i.risksAwaitingReview ? [`${i.risksAwaitingReview} proposed risk${i.risksAwaitingReview === 1 ? " awaits" : "s await"} review.`] : []),
      ...(unhandled.length ? [`High or escalated risks with neither a mitigation activity nor acceptance: ${list(unhandled)}`] : []),
    ]),
    g(3, "mandatory", "Mandatory activities included", [
      ...(missing.length ? [`No activity yet for: ${list(missing)}`] : []),
      ...(i.flaggedActivities.length ? [`Activities whose source no longer applies need a decision: ${list(i.flaggedActivities)}`] : []),
    ]),
    g(4, "owners", "Owners assigned", [
      ...(i.activities.length === 0 ? ["The plan has no activities."] : []),
      ...(noOwner.length ? [`Activities without an owner: ${list(noOwner, 8)}`] : []),
    ]),
    g(5, "dates", "Valid dates and dependencies", [
      ...(i.completionSet ? [] : ["The expected completion date isn't set."]),
      ...(i.dateChangeWaiting ? ["A completion date change is waiting to be accepted or rejected."] : []),
      ...(i.conflicts ? [`${i.conflicts} activit${i.conflicts === 1 ? "y starts" : "ies start"} before a prerequisite finishes.`] : []),
    ]),
    g(6, "cost-resource", "Cost and resource assessed", [
      ...(noEffort.length ? [`Activities without an effort estimate: ${list(noEffort, 8)}`] : []),
      ...(i.envelopeApproval === null
        ? ["The Portfolio Director hasn't approved the investment envelope (Value Creation)."]
        : i.envelopeApproval.current
          ? []
          : ["The investment envelope has changed since the Portfolio Director approved it."]),
    ]),
    g(7, "success-criteria", "Success criteria defined", noCriteria.length ? [`Activities without success criteria: ${list(noCriteria, 8)}`] : []),
    // Every member can read the gates and the case is restricted, so this names nothing in it.
    g(
      8,
      "investment-case",
      "Investment case still holds",
      [
        ...(i.investmentCase.locked ? [] : ["The investment case isn't locked yet. The Portfolio Director locks it in Business Analysis once investment approval is recorded."]),
        ...(i.investmentCase.undecided ? ["The investment case has a point waiting for the Portfolio Director's decision."] : []),
      ],
      i.investmentCase.unchecked ? ["Some assumptions in the investment case haven't been checked yet. This doesn't stop the plan being approved."] : [],
    ),
    g(9, "pd-approval", "Portfolio Director approval", i.approvalCurrent ? [] : ["The Portfolio Director hasn't approved the current plan."]),
  ];
}

/** A fingerprint of what the Portfolio Director approves: activities, dependencies and the completion date. */
export async function planContent(acquisitionId: string) {
  const [acquisition, activities, edges] = await Promise.all([
    db.acquisition.findUniqueOrThrow({ where: { id: acquisitionId }, select: { expectedCompletion: true } }),
    db.activity.findMany({ where: { acquisitionId, removed: false }, orderBy: { ref: "asc" } }),
    db.activityDependency.findMany({ where: { dependent: { acquisitionId, removed: false }, prerequisite: { removed: false } }, include: { dependent: { select: { ref: true } }, prerequisite: { select: { ref: true } } } }),
  ]);
  const content = {
    completion: acquisition.expectedCompletion?.toISOString().slice(0, 10) ?? null,
    activities: activities.map((a) => ({
      ref: a.ref,
      title: a.title,
      workstream: a.workstream,
      startDay: a.startDay,
      durationDays: a.durationDays,
      priority: a.priority,
      ownerRole: a.ownerRole,
      successCriteria: a.successCriteria,
      effortDays: a.effortDays,
      costGbp: a.costGbp,
    })),
    dependencies: edges.map((e) => `${e.dependent.ref}<-${e.prerequisite.ref}`).sort(),
  };
  return { content, hash: createHash("sha256").update(JSON.stringify(content)).digest("hex") };
}

export async function loadGateInputs(acquisitionId: string): Promise<GateInputs> {
  const live = { acquisitionId, removed: false };
  const [questions, readiness, risks, objectives, mandate, obligations, activities, edges, acquisition, waitingDateChange, approval, content, checksAnswered] = await Promise.all([
    db.ddQuestion.findMany({ where: { acquisitionId }, select: { libraryKey: true, priority: true, status: true } }),
    db.readinessItem.findMany({ where: { acquisitionId } }),
    db.risk.findMany({ where: { acquisitionId, status: { in: ["PROPOSED", "APPROVED"] } } }),
    db.thesisItem.findMany({ where: { acquisitionId, status: "APPROVED", kind: "OBJECTIVE" }, select: { id: true, title: true } }),
    db.mandateItem.findMany({ where: { acquisitionId, status: "APPROVED", kind: "MANDATORY" }, select: { id: true, text: true } }),
    db.obligation.findMany({ where: { acquisitionId, status: "APPROVED", discretionary: false }, select: { id: true, title: true } }),
    db.activity.findMany({ where: live }),
    db.activityDependency.findMany({ where: { dependent: live, prerequisite: { removed: false } }, select: { dependentId: true, prerequisiteId: true } }),
    db.acquisition.findUniqueOrThrow({ where: { id: acquisitionId }, select: { expectedCompletion: true, country: true } }),
    db.planDateChange.count({ where: { acquisitionId, status: "PROPOSED" } }),
    db.planApproval.findFirst({ where: { acquisitionId }, orderBy: { createdAt: "desc" } }),
    planContent(acquisitionId),
    db.employmentCheck.count({ where: { acquisitionId, answer: { not: null } } }),
  ]);
  const [envelope, investmentCase] = await Promise.all([envelopeApprovalStatus(acquisitionId), caseGate(acquisitionId)]);
  const covered = new Set(activities.filter((a) => a.sourceId).map((a) => `${a.sourceType}|${a.sourceId}`));
  return {
    ddStarted: questions.length > 0,
    ddCriticalOpen: questions.filter((q) => q.priority === "CRITICAL" && (q.status === "OPEN" || q.status === "ANSWERED")).map((q) => q.libraryKey),
    readinessStarted: readiness.length > 0,
    readinessCriticalOpen: readiness.filter((r) => r.critical && !isResolved(r)).map((r) => r.title),
    employmentChecksOpen: checksApply(acquisition.country) && checksAnswered < EMPLOYMENT_CHECKS.length,
    risksAwaitingReview: risks.filter((r) => r.status === "PROPOSED").length,
    seriousRisks: risks
      .filter((r) => r.status === "APPROVED")
      .filter((r) => {
        const s = scoreRisk({ likelihood: r.likelihood, urgency: r.urgency, impacts: impactsOf(r) });
        return s.band === "HIGH" || s.escalate;
      })
      .map((r) => ({ title: r.title, accepted: Boolean(r.acceptedAt), hasActivity: covered.has(`RISK|${r.id}`) })),
    required: [
      ...objectives.map((o) => ({ kind: "Objective", title: o.title, hasActivity: covered.has(`THESIS_OBJECTIVE|${o.id}`) })),
      ...mandate.map((m) => ({ kind: "Mandate", title: m.text, hasActivity: covered.has(`MANDATE|${m.id}`) })),
      ...obligations.map((o) => ({ kind: "Obligation", title: o.title, hasActivity: covered.has(`OBLIGATION|${o.id}`) })),
    ],
    flaggedActivities: activities.filter((a) => a.sourceNoLongerApplies).map((a) => a.ref),
    activities: activities.map((a) => ({ ref: a.ref, ownerRole: a.ownerRole, successCriteria: a.successCriteria, effortDays: a.effortDays })),
    envelopeApproval: envelope ? { current: envelope.current } : null,
    completionSet: Boolean(acquisition.expectedCompletion),
    conflicts: scheduleConflicts(activities, edges).length,
    dateChangeWaiting: waitingDateChange > 0,
    approvalCurrent: Boolean(approval && approval.contentHash === content.hash),
    investmentCase,
  };
}

export async function getGates(actorId: string, acquisitionId: string) {
  const membership = await requireAcquisitionAccess(actorId, acquisitionId);
  const paused = pausedLabel(membership.acquisition.stage);
  const [inputs, approval] = await Promise.all([
    loadGateInputs(acquisitionId),
    db.planApproval.findFirst({ where: { acquisitionId }, orderBy: { createdAt: "desc" } }),
  ]);
  const gates = evaluateGates(inputs);
  const approver = approval ? await db.user.findUnique({ where: { id: approval.approvedById }, select: { name: true } }) : null;
  return {
    gates,
    readyForApproval: !paused && gates.filter((x) => x.key !== "pd-approval").every((x) => x.passed),
    /** "on hold", "abandoned" or "archived" while the plan can't be approved for that reason, otherwise null. */
    paused,
    approved: gates.find((x) => x.key === "pd-approval")!.passed,
    lastApproval: approval ? { at: approval.createdAt, by: approver?.name ?? "Unknown", note: approval.note, current: inputs.approvalCurrent } : null,
  };
}

async function audit(acquisitionId: string, actorId: string, action: string, entityType: string, entityId: string, after?: object) {
  await db.auditEvent.create({ data: { acquisitionId, actorId, action, entityType, entityId, after } });
}

/** The Portfolio Director knowingly accepts an approved risk, with a reason. The AI can never do this. */
export async function acceptRisk(actorId: string, acquisitionId: string, riskId: string, reason: string) {
  await requireAcquisitionAccess(actorId, acquisitionId, PD_ONLY);
  if (!reason.trim()) throw new PlanningError("Give a reason for accepting the risk.");
  const risk = await db.risk.findFirst({ where: { id: riskId, acquisitionId } });
  if (!risk) throw new PlanningError("Risk not found.");
  if (risk.status !== "APPROVED") throw new PlanningError("Only an approved risk can be accepted.");
  if (risk.acceptedAt) throw new PlanningError("This risk has already been accepted.");
  await db.risk.update({ where: { id: riskId }, data: { acceptedById: actorId, acceptedAt: new Date(), acceptanceReason: reason.trim().slice(0, 1000) } });
  await audit(acquisitionId, actorId, "risk.accepted", "Risk", riskId, { reason: reason.slice(0, 1000) });
}

/** The Portfolio Director approves the plan. Refused while any of gates 1 to 8 fails, or while the deal is paused or closed. */
export async function approvePlan(actorId: string, acquisitionId: string, note: string) {
  const membership = await requireAcquisitionAccess(actorId, acquisitionId, PD_ONLY);
  // Approving would set the stage to "Plan approved" and quietly bring a paused or closed deal back (milestone 8).
  const paused = pausedLabel(membership.acquisition.stage);
  if (paused) throw new PlanningError(`The deal is ${paused}, so the plan can't be approved. Record the stage the deal has returned to first.`);
  const gates = evaluateGates(await loadGateInputs(acquisitionId));
  const failing = gates.filter((x) => x.key !== "pd-approval" && !x.passed);
  if (failing.length) throw new PlanningError(`The plan can't be approved yet. Failing: ${failing.map((x) => `${x.number} ${x.label}`).join(", ")}.`);
  if (gates.find((x) => x.key === "pd-approval")!.passed) throw new PlanningError("This version of the plan is already approved.");
  const { content, hash } = await planContent(acquisitionId);
  const approval = await db.planApproval.create({ data: { acquisitionId, approvedById: actorId, note: note.trim().slice(0, 1000) || null, contentHash: hash, snapshot: content } });
  await db.$transaction([
    db.acquisition.update({ where: { id: acquisitionId }, data: { stage: "PLAN_APPROVED" } }),
    db.stageEvent.create({ data: { acquisitionId, stage: "PLAN_APPROVED", occurredOn: approval.createdAt, note: "100-day plan approved by the Portfolio Director", recordedById: actorId } }),
  ]);
  await audit(acquisitionId, actorId, "plan.approved", "PlanApproval", approval.id, { activities: content.activities.length, hash });
  return approval;
}
