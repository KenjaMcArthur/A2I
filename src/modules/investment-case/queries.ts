import { db } from "@/lib/db";
import { EDITOR_ROLES, requireAcquisitionAccess } from "@/security/access";
import { possibleOwners } from "@/modules/planning/owners";
import { pausedLabel } from "@/modules/planning/paused";
import { envelopeContent } from "@/modules/growth/economics";
import { stagesReached } from "@/security/stage-permissions";
import type { DealStage } from "@/generated/prisma/enums";
import { seesWholeCase } from "./access";
import { addsUp } from "./adds-up";
import {
  assumptionState,
  caseChanges,
  caseHash,
  comparedByCode,
  findDrift,
  investmentApproved,
  isOpen,
  latestFigure,
  statementKey,
  type ApprovedFigure,
  type CaseStatement,
  type Judgement,
} from "./drift";
import { countedReadings, dueReviews, hasTarget, measureOf, targetPosition } from "./reviews";

/**
 * Reads for the investment case (D-36). Functions that take no person are for other modules' own checks (the approval
 * gate and the board) and must never pass titles or figures to someone outside the deal team.
 */
type Numbers = { startValue: unknown; targetValue: unknown };
const number = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const plain = <T extends Numbers>(r: T) => ({ ...r, startValue: number(r.startValue), targetValue: number(r.targetValue) });

/** The case as it would be locked now: approved objectives and assumptions with people's wording and numbers. */
export async function draftCase(acquisitionId: string) {
  const items = await db.thesisItem.findMany({
    where: { acquisitionId, status: "APPROVED", kind: { in: ["OBJECTIVE", "ASSUMPTION"] } },
    include: { caseDraft: { include: { owner: { select: { id: true, name: true } } } } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  return items.map((t) => {
    const d = t.caseDraft ? plain(t.caseDraft) : null;
    // New wording stands alone: the old detail and success measure would contradict it. Version 1 keeps them readable.
    const reworded = Boolean(d?.wording);
    const statement: CaseStatement = {
      thesisItemId: t.id,
      kind: t.kind,
      title: d?.wording ?? t.title,
      detail: reworded ? "" : t.detail,
      successMeasure: reworded ? null : t.successMeasure,
      reworded,
      fieldKey: d?.fieldKey ?? null,
      unit: d?.unit ?? null,
      direction: d?.direction ?? null,
      startValue: d?.startValue ?? null,
      targetValue: d?.targetValue ?? null,
      dueOn: d?.dueOn ?? null,
    };
    return { statement, original: t.title, owner: d?.owner ?? null, wording: d?.wording ?? null };
  });
}

export async function approvedFigures(acquisitionId: string): Promise<ApprovedFigure[]> {
  const facts = await db.fact.findMany({ where: { acquisitionId, status: "APPROVED", valueNumber: { not: null } }, select: { fieldKey: true, valueNumber: true, period: true, createdAt: true } });
  return facts.map((f) => ({ fieldKey: f.fieldKey, value: Number(f.valueNumber), period: f.period, approvedOrder: f.createdAt.getTime() }));
}

/** Approved records that can support a judgement, by reference ("Finding:<id>"). */
export async function evidenceOptions(acquisitionId: string) {
  const where = { acquisitionId, status: "APPROVED" as const };
  const [findings, obligations, risks, facts] = await Promise.all([
    db.finding.findMany({ where, select: { id: true, title: true }, orderBy: { title: "asc" } }),
    db.obligation.findMany({ where, select: { id: true, title: true }, orderBy: { title: "asc" } }),
    db.risk.findMany({ where, select: { id: true, title: true }, orderBy: { title: "asc" } }),
    db.fact.findMany({ where, select: { id: true, fieldKey: true, valueText: true, period: true }, orderBy: { fieldKey: "asc" } }),
  ]);
  return [
    ...findings.map((x) => ({ ref: `Finding:${x.id}`, label: `Finding: ${x.title}` })),
    ...obligations.map((x) => ({ ref: `Obligation:${x.id}`, label: `Obligation: ${x.title}` })),
    ...risks.map((x) => ({ ref: `Risk:${x.id}`, label: `Risk: ${x.title}` })),
    ...facts.map((x) => ({ ref: `Fact:${x.id}`, label: `Fact: ${x.fieldKey.replace(/_/g, " ")}, ${x.valueText}${x.period ? ` (${x.period})` : ""}` })),
  ];
}

/** Everything a person could say a hand-added activity serves, in the words the plan uses for its sources. */
export async function linkOptions(acquisitionId: string) {
  const where = { acquisitionId, status: "APPROVED" as const };
  const [objectives, obligations, mandate, risks] = await Promise.all([
    db.thesisItem.findMany({ where: { ...where, kind: "OBJECTIVE" }, select: { id: true, title: true } }),
    db.obligation.findMany({ where, select: { id: true, title: true } }),
    db.mandateItem.findMany({ where, select: { id: true, text: true } }),
    db.risk.findMany({ where, select: { id: true, title: true } }),
  ]);
  return [
    ...objectives.map((x) => ({ sourceType: "THESIS_OBJECTIVE", sourceId: x.id, label: `Objective: ${x.title}` })),
    ...obligations.map((x) => ({ sourceType: "OBLIGATION", sourceId: x.id, label: `Obligation: ${x.title}` })),
    ...mandate.map((x) => ({ sourceType: "MANDATE", sourceId: x.id, label: `Mandate: ${x.text}` })),
    ...risks.map((x) => ({ sourceType: "RISK", sourceId: x.id, label: `Risk: ${x.title}` })),
  ];
}

export async function currentVersion(acquisitionId: string) {
  const v = await db.caseVersion.findFirst({ where: { acquisitionId }, include: { items: { orderBy: { position: "asc" } } }, orderBy: { version: "desc" } });
  return v && { ...v, items: v.items.map(plain) };
}

/** The locked case against today's evidence and plan. Null while nothing is locked. */
export async function compareCase(acquisitionId: string) {
  const version = await currentVersion(acquisitionId);
  if (!version) return null;
  const [figures, checks, evidence, mandate, activities, initiatives, decisions] = await Promise.all([
    approvedFigures(acquisitionId),
    db.caseCheck.findMany({ where: { acquisitionId }, orderBy: { checkedAt: "desc" } }),
    evidenceOptions(acquisitionId),
    db.mandateItem.findMany({ where: { acquisitionId, status: "APPROVED" }, select: { id: true, text: true }, orderBy: { createdAt: "asc" } }),
    db.activity.findMany({ where: { acquisitionId, removed: false }, select: { id: true, ref: true, title: true, origin: true, sourceType: true, sourceId: true, sourceNoLongerApplies: true }, orderBy: { ref: "asc" } }),
    db.opportunity.findMany({ where: { acquisitionId, status: "APPROVED" }, select: { id: true, ref: true, title: true, thesisItemId: true }, orderBy: { ref: "asc" } }),
    db.driftDecision.findMany({ where: { acquisitionId }, orderBy: { decidedAt: "desc" } }),
  ]);
  const labels = new Map(evidence.map((e) => [e.ref, e.label]));

  const assumptions = version.items
    .filter((s) => s.kind === "ASSUMPTION")
    .map((statement) => {
      const check = checks.find((c) => c.thesisItemId === statement.thesisItemId) ?? null;
      const judgement: Judgement | null = check && { id: check.id, statementKey: check.statementKey, status: check.status, evidenceStands: check.evidence.every((ref) => labels.has(ref)) };
      const state = assumptionState(statement, figures, judgement);
      // A check that no longer counts isn't shown as support.
      const counts = check && !state.byCode && state.status !== "NOT_CHECKED";
      return { statement, state, check: counts ? { ...check, evidenceLabels: check.evidence.map((ref) => labels.get(ref)!) } : null };
    });
  const objectives = version.items.filter((s) => s.kind === "OBJECTIVE");
  const served = [
    ...activities.filter((a) => a.sourceType === "THESIS_OBJECTIVE" && !a.sourceNoLongerApplies).map((a) => a.sourceId),
    ...initiatives.map((o) => o.thesisItemId),
  ];
  const found = findDrift({
    assumptions,
    objectives,
    servedIds: new Set(served.filter((x) => x !== null)),
    planExists: activities.length > 0,
    mandate,
    work: [
      // Generated activities always come from an approved record or A2IK's standard steps, so only hand-added ones can stray.
      ...activities.filter((a) => a.origin === "MANUAL").map((a) => ({ id: a.id, ref: a.ref, title: a.title, type: "activity" as const, linked: a.sourceId !== null && !a.sourceNoLongerApplies })),
      ...initiatives.map((o) => ({ id: o.id, ref: o.ref, title: o.title, type: "initiative" as const, linked: o.thesisItemId !== null })),
    ],
  });
  const drifts = found.map((d) => {
    const decision = decisions.find((x) => x.driftKey === d.key) ?? null;
    return { ...d, decision, open: isOpen(decision) };
  });
  return { version, assumptions, objectives, figures, drifts };
}

/** Reviews whose day has come. None before completion is recorded. */
export async function reviewsDue(acquisition: { id: string; stage: DealStage; expectedCompletion: Date | null }, today: Date) {
  const recorded = await db.stageEvent.findMany({ where: { acquisitionId: acquisition.id }, select: { stage: true } });
  return dueReviews(acquisition.expectedCompletion, stagesReached(acquisition.stage, recorded.map((r) => r.stage)).completed, today);
}

/** Every locked target with its figures and where it stands (D-36 part 2). */
async function targetProgress(acquisitionId: string, items: CaseStatement[]) {
  const targets = items.filter(hasTarget);
  const readings = (await db.caseReading.findMany({ where: { acquisitionId, thesisItemId: { in: targets.map((t) => t.thesisItemId) } }, orderBy: { recordedAt: "desc" } })).map((r) => ({ ...r, value: Number(r.value) }));
  return targets.map((target) => {
    const counted = countedReadings(target, readings);
    return { target, measure: measureOf(target), latest: counted[0] ?? null, position: targetPosition(target, counted[0] ?? null), counted, readings: readings.filter((r) => r.thesisItemId === target.thesisItemId) };
  });
}

/** What approval gate 8 needs. Yes or no only, because every member can read the gates. */
export async function caseGate(acquisitionId: string) {
  const c = await compareCase(acquisitionId);
  return {
    locked: c !== null,
    undecided: c?.drifts.some((d) => d.kind === "BROKEN_ASSUMPTION" && d.open) ?? false,
    unchecked: c?.assumptions.some((a) => a.state.status === "NOT_CHECKED") ?? false,
  };
}

async function mayLock(acquisitionId: string, stage: Parameters<typeof investmentApproved>[0]) {
  const recorded = await db.stageEvent.findMany({ where: { acquisitionId }, select: { stage: true } });
  return investmentApproved(stage, recorded.map((r) => r.stage));
}

/** What waits for the Portfolio Director, for the deal board and My actions. Null for anyone outside the deal team. */
export async function getCaseWork(userId: string, acquisitionId: string, today = new Date()) {
  const { role, acquisition } = await requireAcquisitionAccess(userId, acquisitionId);
  if (!seesWholeCase(role) || pausedLabel(acquisition.stage)) return null;
  const c = await compareCase(acquisitionId);
  const readyToLock = !c && (await mayLock(acquisitionId, acquisition.stage)) && (await draftCase(acquisitionId)).length > 0;
  // Only the latest review is asked for. An earlier one that was skipped can still be filled in on the page.
  const current = c && (await reviewsDue(acquisition, today)).at(-1);
  const progress = current ? await targetProgress(acquisitionId, c.version.items) : [];
  const entered = progress.filter((p) => p.counted.some((r) => r.day === current!.day)).length;
  return {
    locked: c !== null,
    readyToLock,
    toDecide: c?.drifts.filter((d) => d.serious && d.open).length ?? 0,
    mine: role === "PORTFOLIO_DIRECTOR",
    review: current && entered < progress.length ? { ...current, entered, total: progress.length } : null,
    canReview: EDITOR_ROLES.includes(role),
  };
}

export const CASE_HREF = (acquisitionId: string) => `/acquisitions/${acquisitionId}/analysis?tab=case`;

/** The Investment case tab. The deal team gets the whole case; anyone else gets only the targets they own. */
export async function getInvestmentCase(userId: string, acquisitionId: string, today = new Date()) {
  const { role, acquisition } = await requireAcquisitionAccess(userId, acquisitionId);
  const draft = await draftCase(acquisitionId);
  if (!seesWholeCase(role)) {
    const mine = new Set(draft.filter((d) => d.owner?.id === userId).map((d) => d.statement.thesisItemId));
    const version = mine.size ? await currentVersion(acquisitionId) : null;
    const targets = version?.items.filter((s) => mine.has(s.thesisItemId)) ?? [];
    const progress = await targetProgress(acquisitionId, targets);
    return { scope: "own" as const, targets: targets.map((s) => ({ ...s, progress: progress.find((p) => p.target.thesisItemId === s.thesisItemId) ?? null })) };
  }
  const [comparison, versions, people, evidence, links, proposed, approvedStage] = await Promise.all([
    compareCase(acquisitionId),
    db.caseVersion.findMany({ where: { acquisitionId }, include: { items: { orderBy: { position: "asc" } } }, orderBy: { version: "desc" } }),
    possibleOwners(acquisitionId),
    evidenceOptions(acquisitionId),
    linkOptions(acquisitionId),
    db.thesisItem.count({ where: { acquisitionId, status: "PROPOSED", kind: { in: ["OBJECTIVE", "ASSUMPTION"] } } }),
    mayLock(acquisitionId, acquisition.stage),
  ]);
  const lockedItems = comparison?.version.items ?? [];
  const [progress, due, work] = await Promise.all([targetProgress(acquisitionId, lockedItems), reviewsDue(acquisition, today), envelopeContent(acquisitionId)]);
  const userIds = [...progress.flatMap((p) => p.readings.map((r) => r.recordedById)), ...versions.map((v) => v.lockedById), ...(comparison?.drifts ?? []).flatMap((d) => (d.decision ? [d.decision.decidedById] : [])), ...(comparison?.assumptions ?? []).flatMap((a) => (a.check ? [a.check.checkedById] : []))];
  const names = new Map((await db.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  const by = (id: string) => names.get(id) ?? "Unknown";
  const paused = pausedLabel(acquisition.stage);
  const statements = draft.map((d) => d.statement);
  const figures = comparison?.figures ?? (await approvedFigures(acquisitionId));

  /** One row per objective or assumption: the locked wording once there is one, with the working copy beside it to edit. */
  const rows = draft.map((d) => {
    const locked = lockedItems.find((s) => s.thesisItemId === d.statement.thesisItemId) ?? null;
    const shown = locked ?? d.statement;
    const compared = comparison?.assumptions.find((a) => a.statement.thesisItemId === shown.thesisItemId);
    const latest = shown.fieldKey ? latestFigure(figures, shown.fieldKey) : null;
    return {
      ...d,
      shown,
      isLocked: locked !== null,
      changeWaiting: locked !== null && statementKey(locked) !== statementKey(d.statement),
      state: compared?.state ?? null,
      check: compared?.check ? { ...compared.check, by: by(compared.check.checkedById) } : null,
      byCode: comparedByCode(shown),
      latest,
    };
  });
  // A locked item whose source document has since been deleted keeps its place in the case.
  const orphans = lockedItems.filter((s) => !statements.some((x) => x.thesisItemId === s.thesisItemId));

  return {
    scope: "all" as const,
    paused,
    investmentApproved: approvedStage,
    proposed,
    rows,
    orphans: orphans.map((shown) => ({ shown, state: comparison!.assumptions.find((a) => a.statement.thesisItemId === shown.thesisItemId)?.state ?? null })),
    drifts: (comparison?.drifts ?? []).map((d) => ({ ...d, decidedBy: d.decision ? by(d.decision.decidedById) : null })),
    versions: versions.map((v) => ({ ...v, items: v.items.map(plain), lockedBy: by(v.lockedById) })),
    draftHash: caseHash(statements),
    progress: progress.map((p) => ({ ...p, readings: p.readings.map((r) => ({ ...r, by: by(r.recordedById), counts: p.counted.some((x) => x.id === r.id) })), work: addsUp(p.target, work) })),
    /** Locked objectives with no number, which no review can follow. */
    withoutTarget: lockedItems.filter((s) => s.kind === "OBJECTIVE" && !hasTarget(s)).map((s) => s.title),
    reviewsDue: due,
    changes: comparison ? caseChanges(lockedItems, statements) : null,
    figures,
    people,
    evidence,
    links,
    can: { edit: !paused && (role === "INTEGRATION_MANAGER" || role === "PORTFOLIO_DIRECTOR"), decide: !paused && role === "PORTFOLIO_DIRECTOR" },
  };
}

export type InvestmentCase = Extract<Awaited<ReturnType<typeof getInvestmentCase>>, { scope: "all" }>;

/**
 * The block on slide 26: the original case, the position now and the decisions taken. Null for anyone outside the deal
 * team, because every member can open the deck.
 */
export async function getCaseForDeck(userId: string, acquisitionId: string) {
  const { role } = await requireAcquisitionAccess(userId, acquisitionId);
  if (!seesWholeCase(role)) return null;
  const c = await compareCase(acquisitionId);
  if (!c) return { locked: null };
  const [first, decisions, progress] = await Promise.all([
    db.caseVersion.findFirstOrThrow({ where: { acquisitionId, version: 1 }, include: { items: { orderBy: { position: "asc" } } } }),
    db.driftDecision.findMany({ where: { acquisitionId }, orderBy: { decidedAt: "desc" }, select: { title: true, choice: true, reason: true, decidedAt: true } }),
    targetProgress(acquisitionId, c.version.items),
  ]);
  return {
    locked: {
      first: { lockedAt: first.lockedAt, items: first.items.map((s) => ({ kind: s.kind, title: s.title })) },
      current: { version: c.version.version, reason: c.version.reason },
      assumptions: c.assumptions.map((a) => ({ title: a.statement.title, status: a.state.status, explanation: a.state.explanation })),
      targets: progress.map((p) => ({ title: p.target.title, status: p.position.status, explanation: p.position.explanation, latest: p.latest && { day: p.latest.day, asOf: p.latest.asOf, source: p.latest.source } })),
      toDecide: c.drifts.filter((d) => d.serious && d.open).length,
      decisions,
    },
  };
}

export type CaseForDeck = NonNullable<Awaited<ReturnType<typeof getCaseForDeck>>>;
