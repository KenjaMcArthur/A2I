import { db } from "@/lib/db";
import type { CaseCheckStatus, CaseDirection, DriftChoice } from "@/generated/prisma/enums";
import { possibleOwners } from "@/modules/planning/owners";
import { CaseError, requireCaseDirector, requireCaseEditor } from "./access";
import { caseChanges, caseHash, CASE_STATUS_LABELS, CHOICE_LABELS, CHOICES_FOR, COMPARABLE_FIELDS, comparedByCode, investmentApproved, statementKey } from "./drift";
import { compareCase, currentVersion, draftCase, evidenceOptions, linkOptions, reviewsDue } from "./queries";
import { hasTarget, measureOf, reviewLabel } from "./reviews";

/**
 * Changes to the investment case (D-36). The Integration Manager or Portfolio Director prepares wording and numbers
 * and checks assumptions. Only the Portfolio Director locks a version or answers a drift. Every change is audited.
 */
const clean = (v: string, max: number) => v.trim().slice(0, max) || null;

export type DraftInput = {
  wording: string;
  fieldKey: string;
  unit: string;
  direction: CaseDirection | null;
  startValue: number | null;
  targetValue: number | null;
  dueOn: Date | null;
  ownerId: string | null;
};

/** Save wording and numbers to be locked later. A locked version never changes. */
export async function saveCaseDraft(actorId: string, acquisitionId: string, thesisItemId: string, input: DraftInput) {
  await requireCaseEditor(actorId, acquisitionId);
  const item = await db.thesisItem.findFirst({ where: { id: thesisItemId, acquisitionId, status: "APPROVED", kind: { in: ["OBJECTIVE", "ASSUMPTION"] } }, include: { caseDraft: true } });
  if (!item) throw new CaseError("Objective or assumption not found.");
  const objective = item.kind === "OBJECTIVE";
  const wording = clean(input.wording, 500);
  const fieldKey = input.fieldKey || null;
  if (fieldKey && !COMPARABLE_FIELDS.some((f) => f.key === fieldKey)) throw new CaseError("Choose a figure from the list.");
  const unit = fieldKey ? null : clean(input.unit, 40);
  const hasNumbers = input.targetValue !== null;
  if (!hasNumbers && (fieldKey || input.startValue !== null)) throw new CaseError(objective ? "Enter the target number." : "Enter the number that was assumed.");
  if (hasNumbers && !fieldKey && !unit) throw new CaseError("Choose the figure this is measured by, or say what the number counts.");
  if (hasNumbers && input.direction !== "AT_LEAST" && input.direction !== "AT_MOST") throw new CaseError("Say whether the number is a minimum or a maximum.");
  if (input.ownerId && !(await possibleOwners(acquisitionId)).some((p) => p.id === input.ownerId)) throw new CaseError("Choose a team member who can work on this deal.");
  const data = {
    wording: wording === item.title ? null : wording,
    fieldKey,
    unit: hasNumbers ? unit : null,
    direction: hasNumbers ? input.direction : null,
    startValue: objective ? input.startValue : null,
    targetValue: input.targetValue,
    dueOn: objective ? input.dueOn : null,
    ownerId: objective ? input.ownerId : null,
  };
  const b = item.caseDraft;
  const before = b ? { wording: b.wording, fieldKey: b.fieldKey, unit: b.unit, direction: b.direction, startValue: b.startValue, targetValue: b.targetValue, dueOn: b.dueOn, ownerId: b.ownerId } : undefined;
  await db.$transaction([
    db.caseDraft.upsert({ where: { thesisItemId }, create: { thesisItemId, ...data }, update: data }),
    db.auditEvent.create({ data: { acquisitionId, actorId, action: "case.draft_saved", entityType: "CaseDraft", entityId: thesisItemId, before, after: { title: item.title, ...data } } }),
  ]);
}

/**
 * Lock the case as the Portfolio Director sees it now. Version 1 needs investment approval to be recorded. Each later
 * version needs a change and a reason, and leaves the earlier ones untouched.
 */
export async function lockCase(actorId: string, acquisitionId: string, shownHash: string, reason: string) {
  const { acquisition } = await requireCaseDirector(actorId, acquisitionId);
  const recorded = await db.stageEvent.findMany({ where: { acquisitionId }, select: { stage: true } });
  if (!investmentApproved(acquisition.stage, recorded.map((r) => r.stage))) throw new CaseError("Record “Investment approval” on the Acquisition Overview first. The case is locked when investment is approved.");
  const [draft, latest] = await Promise.all([draftCase(acquisitionId), currentVersion(acquisitionId)]);
  const statements = draft.map((d) => d.statement);
  if (statements.length === 0) throw new CaseError("Approve the objectives and assumptions on the Investment thesis tab first.");
  if (caseHash(statements) !== shownHash) throw new CaseError("The case was edited since you opened the page. Read it again first.");
  const why = clean(reason, 2000);
  if (latest) {
    const c = caseChanges(latest.items, statements);
    if (c.added.length + c.changed.length + c.removed.length === 0) throw new CaseError("Nothing has changed since the last version.");
    if (!why) throw new CaseError("Say why the case is changing.");
  }
  const version = (latest?.version ?? 0) + 1;
  return db.$transaction(async (tx) => {
    // Two people locking at once would both ask for the same number; the database refuses the second.
    const v = await tx.caseVersion.create({ data: { acquisitionId, version, reason: latest ? why : null, lockedById: actorId, items: { create: statements.map((s, position) => ({ ...s, position })) } } });
    await tx.auditEvent.create({ data: { acquisitionId, actorId, action: "case.locked", entityType: "CaseVersion", entityId: v.id, after: { title: `Version ${version}`, items: statements.length, reason: v.reason } } });
    return v;
  });
}

/** A person says whether an assumption still holds, and links the approved records that show it. */
export async function checkAssumption(actorId: string, acquisitionId: string, thesisItemId: string, shownKey: string, input: { status: CaseCheckStatus; evidence: string[]; note: string }) {
  await requireCaseEditor(actorId, acquisitionId);
  const item = (await currentVersion(acquisitionId))?.items.find((s) => s.thesisItemId === thesisItemId && s.kind === "ASSUMPTION");
  if (!item) throw new CaseError("Lock the investment case first.");
  if (statementKey(item) !== shownKey) throw new CaseError("The case changed since you opened the page. Read it again first.");
  if (comparedByCode(item)) throw new CaseError("Code compares this one with the approved figure, so nobody sets its status by hand.");
  if (!["HOLDING", "IN_DOUBT", "BROKEN"].includes(input.status)) throw new CaseError("Choose whether the assumption holds.");
  const evidence = [...new Set(input.evidence)];
  if (evidence.length === 0) throw new CaseError("Choose at least one approved record that shows this.");
  const labels = new Map((await evidenceOptions(acquisitionId)).map((e) => [e.ref, e.label]));
  if (!evidence.every((ref) => labels.has(ref))) throw new CaseError("Choose approved records from this deal.");
  const note = clean(input.note, 1000);
  await db.$transaction(async (tx) => {
    const c = await tx.caseCheck.create({ data: { acquisitionId, thesisItemId, statementKey: shownKey, status: input.status, evidence, note, checkedById: actorId } });
    await tx.auditEvent.create({ data: { acquisitionId, actorId, action: "case.checked", entityType: "CaseCheck", entityId: c.id, after: { title: item.title, status: CASE_STATUS_LABELS[input.status], evidence: evidence.map((ref) => labels.get(ref)!), note } } });
  });
}

/** The Portfolio Director answers one drift. The answer covers exactly what was shown: if the figures move, it's asked again. */
export async function decideDrift(actorId: string, acquisitionId: string, driftKey: string, input: { choice: DriftChoice; reason: string }) {
  await requireCaseDirector(actorId, acquisitionId);
  const drift = (await compareCase(acquisitionId))?.drifts.find((d) => d.key === driftKey);
  if (!drift) throw new CaseError("This has changed since you opened the page. Read it again first.");
  if (!CHOICES_FOR[drift.kind].includes(input.choice)) throw new CaseError("Choose what to do about this.");
  const reason = clean(input.reason, 2000);
  if (!reason) throw new CaseError("Give a reason. It goes into the decision register.");
  await db.$transaction(async (tx) => {
    const d = await tx.driftDecision.create({ data: { acquisitionId, driftKey, title: drift.title, choice: input.choice, reason, decidedById: actorId } });
    await tx.auditEvent.create({ data: { acquisitionId, actorId, action: "drift.decided", entityType: "DriftDecision", entityId: d.id, after: { title: drift.title, status: CHOICE_LABELS[input.choice], reason, found: drift.detail } } });
  });
}

/** Say what a hand-added activity serves. It then counts as covering that objective, obligation, mandate item or risk. */
export async function linkActivity(actorId: string, acquisitionId: string, activityId: string, sourceType: string, sourceId: string) {
  await requireCaseEditor(actorId, acquisitionId);
  const activity = await db.activity.findFirst({ where: { id: activityId, acquisitionId, removed: false, origin: "MANUAL" } });
  if (!activity) throw new CaseError("Activity not found.");
  const target = (await linkOptions(acquisitionId)).find((l) => l.sourceType === sourceType && l.sourceId === sourceId);
  if (!target) throw new CaseError("Choose what this activity serves.");
  await db.$transaction([
    db.activity.update({ where: { id: activityId }, data: { sourceType, sourceId, sourceNoLongerApplies: false } }),
    db.auditEvent.create({ data: { acquisitionId, actorId, action: "activity.linked", entityType: "Activity", entityId: activityId, after: { title: `${activity.ref} ${activity.title}`, note: `Serves ${target.label}` } } }),
  ]);
}

/**
 * Enter the latest figure for one target at a review, with its source (D-36 part 2). Figures are never edited: entering
 * another for the same review corrects it, and the first stays in the history.
 */
export async function recordReading(actorId: string, acquisitionId: string, thesisItemId: string, shownMeasure: string, input: { day: number; value: number | null; asOf: Date | null; source: string; note: string }, today = new Date()) {
  const { acquisition } = await requireCaseEditor(actorId, acquisitionId);
  const target = (await currentVersion(acquisitionId))?.items.find((s) => s.thesisItemId === thesisItemId && hasTarget(s));
  if (!target) throw new CaseError("Only a locked objective with a target number can have a figure.");
  if (measureOf(target) !== shownMeasure) throw new CaseError("The target changed since you opened the page. Read it again first.");
  if (!(await reviewsDue(acquisition, today)).some((r) => r.day === input.day)) throw new CaseError("Choose a review whose day has come.");
  if (input.value === null) throw new CaseError("Enter the figure.");
  if (!input.asOf) throw new CaseError("Enter the date the figure is from.");
  if (input.asOf > today) throw new CaseError("The figure can't be from a later date than today.");
  const source = clean(input.source, 500);
  if (!source) throw new CaseError("Say where the figure comes from.");
  const { day, value, asOf } = input;
  const note = clean(input.note, 1000);
  await db.$transaction(async (tx) => {
    const r = await tx.caseReading.create({ data: { acquisitionId, thesisItemId, measure: shownMeasure, day, value, asOf, source, note, recordedById: actorId } });
    await tx.auditEvent.create({ data: { acquisitionId, actorId, action: "case.figure_recorded", entityType: "CaseReading", entityId: r.id, after: { title: target.title, review: reviewLabel(day), value, asOf, source, note } } });
  });
}
