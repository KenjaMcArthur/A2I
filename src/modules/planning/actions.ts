"use server";

import { refresh } from "next/cache";
import { getCurrentUser } from "@/security/session";
import { AccessDeniedError } from "@/security/access";
import type { ActionState } from "@/modules/assessment/actions";
import { PlanningError } from "./errors";
import { addMandateFromLibrary, addMandateItem, decideMandateItem, decideTomDecision, editMandateItem, proposeTomDecision, type TomInput } from "./mandate";
import { addActivity, addDependency, editActivity, generateActivities, removeActivity, removeDependency, type ActivityInput } from "./plan";
import type { Conflict } from "./dependencies";
import { changeCompletionDate, decideDateChange, recordStage } from "./stages";
import type { DealStage } from "@/generated/prisma/enums";
import { AiNotConfiguredError, AiOutputError } from "@/ai";
import { proposeObligations, rejectObligation, validateObligation } from "./obligations";
import { startReadinessChecklist, updateReadinessItem, type ReadinessUpdate } from "./readiness";
import { acknowledgeHandover } from "./handover";
import { acceptRisk, approvePlan } from "./gates";

/**
 * Server actions for the Integration pages. Every action re-checks the signed-in user, and the service it
 * calls re-checks their role, so a hidden button is never the only protection.
 */
const ROLE_MESSAGE = "Your role on this acquisition can't do this.";

async function handle(run: () => Promise<string | void>): Promise<ActionState> {
  let message: string | void;
  try {
    message = await run();
  } catch (e) {
    if (e instanceof PlanningError) return { error: e.message };
    if (e instanceof AccessDeniedError) return { error: ROLE_MESSAGE };
    throw e;
  }
  refresh();
  return message ? { message } : {};
}

const text = (form: FormData, name: string) => String(form.get(name) ?? "");
const optionalInt = (form: FormData, name: string) => (text(form, name).trim() === "" ? null : Number(text(form, name)));

function conflictMessage(conflicts: Conflict[]): string | void {
  if (conflicts.length === 0) return;
  return `Saved, but check the timing: ${conflicts.length === 1 ? "this activity starts" : `${conflicts.length} activities start`} before a prerequisite finishes.`;
}

// --- Mandate and operating model ----------------------------------------------------------------------------

export async function addMandateFromLibraryAction(acquisitionId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  return handle(async () => {
    const keys = form.getAll("keys").map(String);
    if (keys.length === 0) throw new PlanningError("Tick at least one item.");
    const n = await addMandateFromLibrary(user.id, acquisitionId, keys);
    return `${n} item${n === 1 ? "" : "s"} proposed. A Portfolio Director approves them.`;
  });
}

function mandateInput(form: FormData) {
  return { kind: text(form, "kind") as "MANDATORY" | "EXPECTATION", workstream: text(form, "workstream"), text: text(form, "text") };
}

export async function addMandateItemAction(acquisitionId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  return handle(async () => {
    await addMandateItem(user.id, acquisitionId, mandateInput(form));
  });
}

export async function editMandateItemAction(acquisitionId: string, id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  return handle(() => editMandateItem(user.id, acquisitionId, id, mandateInput(form)));
}

export async function decideMandateAction(acquisitionId: string, id: string, decision: "APPROVED" | "REJECTED", _prev: ActionState, form?: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  return handle(() => decideMandateItem(user.id, acquisitionId, id, decision, form ? text(form, "reason") : undefined));
}

export async function proposeTomAction(acquisitionId: string, workstream: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  const input: TomInput = {
    workstream,
    approach: text(form, "approach") as TomInput["approach"],
    decisionRights: text(form, "decisionRights"),
    reportingLine: text(form, "reportingLine"),
    rationale: text(form, "rationale"),
  };
  return handle(async () => {
    await proposeTomDecision(user.id, acquisitionId, input);
  });
}

export async function decideTomAction(acquisitionId: string, id: string, decision: "APPROVED" | "REJECTED", _prev: ActionState, form?: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  return handle(() => decideTomDecision(user.id, acquisitionId, id, decision, form ? text(form, "reason") : undefined));
}

// --- Plan ---------------------------------------------------------------------------------------------------

export async function generatePlanAction(acquisitionId: string, _prev: ActionState): Promise<ActionState> {
  const user = await getCurrentUser();
  return handle(async () => {
    const r = await generateActivities(user.id, acquisitionId);
    const parts = [`${r.added} added`, `${r.updated} refreshed`];
    if (r.keptEdits) parts.push(`${r.keptEdits} kept as you edited or removed them`);
    if (r.flagged) parts.push(`${r.flagged} flagged because their source no longer applies`);
    return `Plan generated from approved records: ${parts.join(", ")}.`;
  });
}

function activityInput(form: FormData): ActivityInput {
  return {
    title: text(form, "title"),
    description: text(form, "description"),
    workstream: text(form, "workstream"),
    startDay: Number(text(form, "startDay")),
    durationDays: Number(text(form, "durationDays")),
    priority: text(form, "priority") as ActivityInput["priority"],
    ownerRole: text(form, "ownerRole"),
    successCriteria: text(form, "successCriteria"),
    effortDays: optionalInt(form, "effortDays"),
    costGbp: optionalInt(form, "costGbp"),
  };
}

export async function addActivityAction(acquisitionId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  return handle(async () => {
    const a = await addActivity(user.id, acquisitionId, activityInput(form));
    return `${a.ref} added.`;
  });
}

export async function editActivityAction(acquisitionId: string, id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  return handle(async () => conflictMessage(await editActivity(user.id, acquisitionId, id, activityInput(form))));
}

export async function removeActivityAction(acquisitionId: string, id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  return handle(() => removeActivity(user.id, acquisitionId, id, text(form, "reason")));
}

export async function addDependencyAction(acquisitionId: string, dependentId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  return handle(async () => conflictMessage(await addDependency(user.id, acquisitionId, dependentId, text(form, "prerequisiteId"))));
}

export async function removeDependencyAction(acquisitionId: string, dependencyId: string, _prev: ActionState): Promise<ActionState> {
  const user = await getCurrentUser();
  return handle(() => removeDependency(user.id, acquisitionId, dependencyId));
}

export async function setCompletionAction(acquisitionId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  const raw = text(form, "completion");
  return handle(async () => {
    const r = await changeCompletionDate(user.id, acquisitionId, raw ? new Date(`${raw}T00:00:00Z`) : null, text(form, "reason") || "Expected completion date changed");
    if (!r.applied) return "The plan already has dates, so the new completion date is proposed. Review the date changes below, then accept or reject them.";
  });
}

// --- Part 2: obligations, Day 1 readiness, stages, date changes, handover, gates -----------------------------

export async function proposeObligationsAction(acquisitionId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  return handle(async () => {
    const versionId = text(form, "versionId");
    if (!versionId) throw new PlanningError("Choose a document.");
    try {
      const r = await proposeObligations(user.id, acquisitionId, versionId);
      return `${r.obligations} obligation${r.obligations === 1 ? "" : "s"} proposed${r.unverified ? `, ${r.unverified} with a quote that couldn't be found` : ""}. Validate each one.`;
    } catch (e) {
      if (e instanceof AiNotConfiguredError || e instanceof AiOutputError) throw new PlanningError(e.message);
      throw e;
    }
  });
}

export async function validateObligationAction(acquisitionId: string, id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  if (form.get("mode") !== "edit") return handle(() => validateObligation(user.id, acquisitionId, id));
  const due = text(form, "dueDay").trim();
  return handle(() =>
    validateObligation(user.id, acquisitionId, id, { dueDay: due === "" ? null : Number(due), ownerRole: text(form, "ownerRole"), note: text(form, "note") }),
  );
}

export async function rejectObligationAction(acquisitionId: string, id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  return handle(() => rejectObligation(user.id, acquisitionId, id, text(form, "reason")));
}

export async function startReadinessAction(acquisitionId: string, _prev: ActionState): Promise<ActionState> {
  const user = await getCurrentUser();
  return handle(async () => {
    const n = await startReadinessChecklist(user.id, acquisitionId);
    return `${n} items added to the Day 1 checklist.`;
  });
}

export async function updateReadinessAction(acquisitionId: string, id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  return handle(() =>
    updateReadinessItem(user.id, acquisitionId, id, {
      status: text(form, "status") as ReadinessUpdate["status"],
      ownerRole: text(form, "ownerRole"),
      dueDay: Number(text(form, "dueDay")),
      evidence: text(form, "evidence"),
      contingency: text(form, "contingency"),
      escalation: text(form, "escalation"),
      statusReason: text(form, "statusReason"),
    }),
  );
}

export async function recordStageAction(acquisitionId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  const raw = text(form, "occurredOn");
  return handle(async () => {
    if (!raw) throw new PlanningError("Enter the date it happened.");
    const r = await recordStage(user.id, acquisitionId, { stage: text(form, "stage") as DealStage, occurredOn: new Date(`${raw}T00:00:00Z`), note: text(form, "note") });
    if (r.dateChange && !r.dateChange.applied) return "Recorded. Completion was on a different day from the plan, so new plan dates are proposed on the Integration page.";
    return "Recorded.";
  });
}

export async function decideDateChangeAction(acquisitionId: string, id: string, accept: boolean, _prev: ActionState): Promise<ActionState> {
  const user = await getCurrentUser();
  return handle(async () => {
    await decideDateChange(user.id, acquisitionId, id, accept);
    return accept ? "New dates accepted." : "Date change rejected; the plan keeps its dates.";
  });
}

export async function acknowledgeHandoverAction(acquisitionId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  return handle(async () => {
    await acknowledgeHandover(user.id, acquisitionId, text(form, "note"));
  });
}

export async function acceptRiskAction(acquisitionId: string, riskId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  return handle(() => acceptRisk(user.id, acquisitionId, riskId, text(form, "reason")));
}

export async function approvePlanAction(acquisitionId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  return handle(async () => {
    await approvePlan(user.id, acquisitionId, text(form, "note"));
    return "Plan approved.";
  });
}
