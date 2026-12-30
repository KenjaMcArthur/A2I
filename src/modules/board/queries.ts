import { db } from "@/lib/db";
import type { AcquisitionRole } from "@/generated/prisma/enums";
import { citationsVisibleTo, controlledRecordsVisibleTo, EDITOR_ROLES, evidenceVisibleTo, requireAcquisitionAccessWithLevels } from "@/security/access";
import { workstreamName } from "@/modules/assessment/library";
import { findRecord, recordHref, recordTypeOfEntity } from "@/modules/collaboration/records";
import { envelopeApprovalStatus, envelopeProblems } from "@/modules/growth/economics";
import { dayToDate, endDay } from "@/modules/planning/dependencies";
import { getGates } from "@/modules/planning/gates";
import { mayMove, possibleOwners } from "@/modules/planning/owners";
import { pausedLabel } from "@/modules/planning/paused";
import { isResolved } from "@/modules/planning/readiness";
import { CASE_HREF, getCaseWork } from "@/modules/investment-case/queries";
import { reviewLabel } from "@/modules/investment-case/reviews";
import { getPeopleWork } from "@/modules/people/queries";
import {
  activityColumn,
  daysUntil,
  isPast,
  questionsColumn,
  questionsSummary,
  readinessColumn,
  reviewColumn,
  summariseCards,
  type BoardCard,
} from "./columns";

/**
 * The deal board (decision D-31): every piece of work on one acquisition, gathered from the records that already
 * hold it. There is no separate task table. Records this person can't see (role, stage and document level, FR-27)
 * never become a card and are never counted, so a number on the page can't give them away.
 */
const PD_ONLY: AcquisitionRole[] = ["PORTFOLIO_DIRECTOR"];
const PD_LABEL = "Portfolio Director";
const EDITORS_LABEL = "Integration Manager or Portfolio Director";
const base = { detail: null, workstream: null, owners: [], mine: false, critical: false, blocked: false, overdue: false, due: null, day: null, count: 1, move: null, assign: null } satisfies Partial<BoardCard>;

/** The named person first, then the job role, without saying the same thing twice. */
function ownerNames(r: { owner: { name: string } | null; ownerRole: string | null }): string[] {
  return [...new Set([r.owner?.name, r.ownerRole].filter((x) => x != null && x !== ""))] as string[];
}

export async function getBoard(userId: string, acquisitionId: string, today: Date) {
  const { acquisition, role, levels } = await requireAcquisitionAccessWithLevels(userId, acquisitionId);
  const paused = pausedLabel(acquisition.stage);
  const canAssign = EDITOR_ROLES.includes(role) && !paused;
  const canMove = (ownerId: string | null) => !paused && mayMove(role, userId, ownerId);
  // Nothing is late while a deal is paused or closed.
  const late = (due: Date | null) => !paused && isPast(due, today);
  const completion = acquisition.expectedCompletion;
  const dayOf = (date: Date | null) => (date && completion ? daysUntil(date, completion) : null);
  const dateOf = (day: number) => (completion ? dayToDate(completion, day) : null);

  const [activities, readiness, questions, reviews, approvals, gates, people, peopleWork, caseWork] = await Promise.all([
    db.activity.findMany({ where: { acquisitionId, removed: false }, include: { owner: { select: { name: true } } } }),
    db.readinessItem.findMany({ where: { acquisitionId }, include: { owner: { select: { name: true } } } }),
    db.ddQuestion.findMany({ where: { acquisitionId }, select: { workstream: true, status: true, priority: true, dueDate: true, owner: { select: { id: true, name: true } } } }),
    db.reviewRequest.findMany({ where: { acquisitionId }, include: { assignee: { select: { name: true } } } }),
    approvalCards(acquisitionId, role, levels),
    getGates(userId, acquisitionId),
    canAssign ? possibleOwners(acquisitionId) : [],
    getPeopleWork(userId, acquisitionId),
    getCaseWork(userId, acquisitionId, today),
  ]);
  const cards: BoardCard[] = [];

  for (const a of activities) {
    const day = endDay(a);
    const due = dateOf(day);
    const column = activityColumn(a.progress);
    cards.push({
      ...base,
      key: `activity-${a.id}`,
      kind: "activity",
      title: a.title,
      detail: a.progress === "BLOCKED" ? `${a.ref} · Blocked: ${a.progressNote}` : a.ref,
      column,
      workstream: a.workstream,
      owners: ownerNames(a),
      mine: a.ownerId === userId,
      critical: a.priority === "CRITICAL",
      blocked: a.progress === "BLOCKED",
      overdue: column !== "DONE" && late(due),
      due,
      day,
      href: recordHref(acquisitionId, "activity", a.id),
      move: canMove(a.ownerId) ? { type: "activity", id: a.id, current: a.progress } : null,
      assign: canAssign ? { type: "activity", id: a.id, ownerId: a.ownerId } : null,
    });
  }

  for (const r of readiness) {
    const due = dateOf(r.dueDay);
    const column = readinessColumn(r.status, isResolved(r));
    cards.push({
      ...base,
      key: `readiness-${r.id}`,
      kind: "readiness",
      title: r.title,
      detail: r.status === "BLOCKED" && r.statusReason ? `Blocked: ${r.statusReason}` : r.category,
      column,
      owners: ownerNames(r),
      mine: r.ownerId === userId,
      critical: r.critical,
      blocked: r.status === "BLOCKED",
      overdue: column !== "DONE" && late(due),
      due,
      day: r.dueDay,
      href: `/acquisitions/${acquisitionId}/integration?tab=day-1`,
      move: canMove(r.ownerId) ? { type: "readiness", id: r.id, current: r.status } : null,
      assign: canAssign ? { type: "readiness", id: r.id, ownerId: r.ownerId } : null,
    });
  }

  // Up to 88 questions would bury everything else, so each workstream's questions share one card.
  for (const workstream of new Set(questions.map((q) => q.workstream))) {
    const own = questions.filter((q) => q.workstream === workstream);
    const open = own.filter((q) => q.status === "OPEN" || q.status === "ANSWERED");
    const s = questionsSummary(own);
    const column = questionsColumn(own.map((q) => q.status));
    cards.push({
      ...base,
      key: `dd-${workstream}`,
      kind: "dd",
      title: `${workstreamName(workstream)} questions`,
      detail: [`${s.closed} of ${s.total} closed`, ...(s.waiting ? [`${s.waiting} to accept`] : []), ...(s.criticalOpen ? [`${s.criticalOpen} critical open`] : [])].join(" · "),
      column,
      workstream,
      owners: [...new Set(open.flatMap((q) => (q.owner ? [q.owner.name] : [])))].sort(),
      mine: open.some((q) => q.owner?.id === userId) || (s.waiting > 0 && EDITOR_ROLES.includes(role)),
      critical: s.criticalOpen > 0,
      overdue: late(s.due),
      due: s.due,
      day: dayOf(s.due),
      href: `/acquisitions/${acquisitionId}/analysis?tab=dd`,
      count: column === "NEEDS_APPROVAL" ? s.waiting : 1,
    });
  }

  const reviewCards = await Promise.all(
    reviews.map(async (r): Promise<BoardCard | null> => {
      const type = recordTypeOfEntity(r.entityType);
      const record = type && (await findRecord(acquisitionId, type, r.entityId, levels));
      if (!record) return null;
      const column = reviewColumn(r.status);
      return {
        ...base,
        key: `review-${r.id}`,
        kind: "review",
        title: `Review: ${record.title}`,
        column,
        owners: [r.assignee.name],
        mine: r.assigneeId === userId,
        overdue: column !== "DONE" && late(r.dueOn),
        due: r.dueOn,
        day: dayOf(r.dueOn),
        href: recordHref(acquisitionId, record.type, r.entityId),
      };
    }),
  );
  cards.push(...reviewCards.filter((c) => c !== null), ...approvals);

  // People work (D-34) becomes a card only for those who can open the People page.
  if (peopleWork) {
    const page = `/acquisitions/${acquisitionId}/people`;
    const { roles, offers, checks } = peopleWork;
    const hr = peopleWork.hasHrLead ? "HR lead" : "Integration Manager";
    const people = { ...base, workstream: "WS04", kind: "people" as const };
    if (roles) cards.push({ ...people, key: "approve-key-roles", title: `${roles} key ${roles === 1 ? "role" : "roles"} to decide`, column: "NEEDS_APPROVAL", owners: [hr], mine: peopleWork.canEdit, count: roles, href: page });
    if (offers) cards.push({ ...people, key: "approve-retention", title: `${offers} retention ${offers === 1 ? "offer" : "offers"} to decide`, column: "NEEDS_APPROVAL", owners: [PD_LABEL], mine: peopleWork.canApproveRetention, count: offers, href: `${page}?tab=retention` });
    const { messagesToCheck, messagesReturned, messagesToApprove, messagesForMe, messagesNeedDirector, changesToRate, changesToApprove, checkIns } = peopleWork;
    const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
    if (messagesToCheck) cards.push({ ...people, key: "check-messages", title: `${count(messagesToCheck, "message")} for HR to check`, column: "NEEDS_APPROVAL", owners: [hr], mine: peopleWork.canEdit, count: messagesToCheck, href: `${page}?tab=messages` });
    if (messagesReturned) cards.push({ ...people, key: "returned-messages", title: `${count(messagesReturned, "message")} sent back to change`, column: "IN_PROGRESS", owners: ["Integration Manager"], mine: peopleWork.canDescribeChange, count: messagesReturned, href: `${page}?tab=messages` });
    if (messagesToApprove) cards.push({ ...people, key: "approve-messages", title: `${count(messagesToApprove, "message")} to approve`, column: "NEEDS_APPROVAL", owners: [messagesNeedDirector ? PD_LABEL : EDITORS_LABEL], mine: messagesForMe > 0, count: messagesToApprove, href: `${page}?tab=messages` });
    if (changesToRate) cards.push({ ...people, key: "rate-changes", title: `${count(changesToRate, "change")} for HR to rate`, column: "NEEDS_APPROVAL", owners: [hr], mine: peopleWork.canEdit, count: changesToRate, href: `${page}?tab=changes` });
    if (changesToApprove) cards.push({ ...people, key: "approve-changes", title: `${count(changesToApprove, "change")} to the mandate to approve`, column: "NEEDS_APPROVAL", owners: [PD_LABEL], mine: peopleWork.canApproveRetention, count: changesToApprove, href: `${page}?tab=changes` });
    for (const c of checkIns) cards.push({ ...people, key: `check-in-${c.day}`, title: `Day ${c.day} staff check-in`, column: "TODO", owners: [hr], mine: peopleWork.canEdit, overdue: late(c.due), due: c.due, day: c.day, href: `${page}?tab=check-ins` });
    if (checks.length) {
      const open = checks.filter((c) => !c.answer);
      const day = open.length ? Math.min(...open.map((c) => c.dueDay)) : null;
      const due = day === null ? null : dateOf(day);
      cards.push({
        ...people,
        key: "employment-checks",
        title: "Employment checks",
        detail: `${checks.length - open.length} of ${checks.length} answered`,
        column: open.length === 0 ? "DONE" : open.length === checks.length ? "TODO" : "IN_PROGRESS",
        owners: [...new Set(open.flatMap((c) => (c.owner ? [c.owner.name] : [])))].sort(),
        mine: open.some((c) => c.ownerId === userId),
        critical: open.length > 0,
        overdue: late(due),
        due,
        day,
        href: `${page}?tab=checks`,
      });
    }
  }

  // The investment case (D-36) becomes a card only for the deal team.
  if (caseWork) {
    const card = { ...base, kind: "approval" as const, column: "NEEDS_APPROVAL" as const, owners: [PD_LABEL], mine: caseWork.mine, href: CASE_HREF(acquisitionId) };
    if (caseWork.readyToLock) cards.push({ ...card, key: "lock-case", title: "Lock the investment case" });
    if (caseWork.toDecide) cards.push({ ...card, key: "decide-drift", title: `${caseWork.toDecide} ${caseWork.toDecide === 1 ? "point" : "points"} away from the investment case to decide`, count: caseWork.toDecide });
    const r = caseWork.review;
    if (r) cards.push({ ...card, key: `case-review-${r.day}`, kind: "case", title: `${reviewLabel(r.day)} review of the investment case`, detail: `${r.entered} of ${r.total} figures entered`, column: r.entered ? "IN_PROGRESS" : "TODO", owners: [EDITORS_LABEL], mine: caseWork.canReview, overdue: late(r.due), due: r.due, day: dayOf(r.due) });
  }

  if (gates.readyForApproval && !gates.approved) {
    cards.push({
      ...base,
      key: "approve-plan",
      kind: "approval",
      title: "Approve the 100-day plan",
      detail: "Every other gate has passed",
      column: "NEEDS_APPROVAL",
      owners: [PD_LABEL],
      mine: PD_ONLY.includes(role),
      href: `/acquisitions/${acquisitionId}/integration?tab=approval`,
    });
  }

  return {
    role,
    paused,
    /** Who can be named as an owner. Empty for people who may not name one. */
    people,
    cards,
    summary: {
      ...summariseCards(cards),
      daysToCompletion: completion ? daysUntil(completion, today) : null,
      completion,
      gatesPassed: gates.gates.filter((g) => g.passed).length,
      gatesTotal: gates.gates.length,
      /** Serious points away from the investment case with no decision. Null for anyone outside the deal team. */
      drift: caseWork && { locked: caseWork.locked, toDecide: caseWork.toDecide },
      /** Decisions this person can make. An abandoned or archived deal asks nothing more of anyone (as in My actions). */
      decisions: acquisition.stage === "ABANDONED" || acquisition.stage === "ARCHIVED" ? [] : cards.filter((c) => c.column === "NEEDS_APPROVAL" && c.mine),
    },
  };
}

export type Board = Awaited<ReturnType<typeof getBoard>>;

/** One card per type of proposal waiting for a person, linking to the page where the evidence is reviewed. */
async function approvalCards(acquisitionId: string, role: AcquisitionRole, levels: Parameters<typeof citationsVisibleTo>[0]): Promise<BoardCard[]> {
  const waiting = { acquisitionId, status: "PROPOSED" as const };
  const controlled = controlledRecordsVisibleTo(levels);
  const [facts, thesis, findings, risks, maturity, obligations, items, dates, mandate, tom, opportunities, withoutEffort, envelope, problems] = await Promise.all([
    db.fact.count({ where: { ...waiting, ...evidenceVisibleTo(levels) } }),
    db.thesisItem.count({ where: { ...waiting, ...citationsVisibleTo(levels) } }),
    db.finding.count({ where: { ...waiting, ...controlled } }),
    db.risk.count({ where: { ...waiting, ...controlled } }),
    db.maturityAssessment.count({ where: { ...waiting, ...controlled } }),
    db.obligation.count({ where: { ...waiting, ...controlled } }),
    db.financialItem.count({ where: { ...waiting, ...controlled } }),
    db.planDateChange.count({ where: waiting }),
    db.mandateItem.count({ where: waiting }),
    db.tomDecision.count({ where: waiting }),
    db.opportunity.count({ where: { ...waiting, ...citationsVisibleTo(levels) } }),
    db.activity.count({ where: { acquisitionId, removed: false, effortDays: null } }),
    envelopeApprovalStatus(acquisitionId),
    envelopeProblems(acquisitionId),
  ]);
  const page = `/acquisitions/${acquisitionId}`;
  // Asked for only when it can sensibly be approved: every activity has an effort estimate (gate 6) and nothing blocks it.
  const envelopeReady = withoutEffort === 0 && problems.length === 0 && !envelope?.current;
  // [key, how many, singular, plural, who decides, where]
  const rows: [string, number, string, string, "EDITORS" | "PD", string][] = [
    ["facts", facts, "fact", "facts", "EDITORS", `${page}/documents`],
    ["thesis", thesis, "thesis item", "thesis items", "EDITORS", `${page}/analysis?tab=thesis`],
    ["findings", findings, "finding", "findings", "EDITORS", `${page}/analysis?tab=risks`],
    ["risks", risks, "risk", "risks", "EDITORS", `${page}/analysis?tab=risks`],
    ["maturity", maturity, "maturity rating", "maturity ratings", "EDITORS", `${page}/analysis?tab=maturity`],
    ["obligations", obligations, "obligation", "obligations", "EDITORS", `${page}/analysis?tab=obligations`],
    ["items", items, "adjustment or debt-like item", "adjustments or debt-like items", "EDITORS", `${page}/analysis?tab=financials`],
    ["dates", dates, "completion date change", "completion date changes", "EDITORS", `${page}/integration?tab=plan`],
    ["mandate", mandate, "mandate item", "mandate items", "PD", `${page}/integration?tab=mandate`],
    ["tom", tom, "operating model decision", "operating model decisions", "PD", `${page}/integration?tab=operating-model`],
    ["opportunities", opportunities, "growth initiative", "growth initiatives", "PD", `${page}/value-creation?tab=opportunities`],
    ["envelope", envelopeReady ? 1 : 0, "investment envelope", "investment envelopes", "PD", `${page}/value-creation?tab=economics`],
  ];
  return rows
    .filter(([, n]) => n > 0)
    .map(([key, n, one, many, who, href]) => ({
      ...base,
      key: `approve-${key}`,
      kind: "approval" as const,
      title: `${n} ${n === 1 ? one : many} to decide`,
      column: "NEEDS_APPROVAL" as const,
      owners: [who === "PD" ? PD_LABEL : EDITORS_LABEL],
      mine: (who === "PD" ? PD_ONLY : EDITOR_ROLES).includes(role),
      count: n,
      href,
    }));
}
