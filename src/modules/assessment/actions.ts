"use server";

import { refresh } from "next/cache";
import { getCurrentUser } from "@/security/session";
import { AccessDeniedError } from "@/security/access";
import { AiNotConfiguredError } from "@/ai";
import { proposeFromAllDocuments } from "./proposals";
import { approveFinding, approveMaturity, approveRecords, approveRisk, approveThesisItem, AssessmentReviewError, rejectAssessmentRecord, type RecordKind } from "./review";
import { acceptAnswer, answerQuestion, assignQuestion, DdError, markNotApplicable, startDueDiligence } from "./dd";
import type { ImpactKey } from "./library";

/**
 * Server actions for the Business Analysis pages. The acquisition and record ids are bound on the server
 * page; every action re-checks the signed-in user and their role in the service it calls.
 */
export type ActionState = { error?: string; message?: string };

const ROLE_MESSAGE = "Your role on this acquisition can't do this.";

async function handle(run: () => Promise<string | void>): Promise<ActionState> {
  let message: string | void;
  try {
    message = await run();
  } catch (e) {
    if (e instanceof AssessmentReviewError || e instanceof DdError || e instanceof AiNotConfiguredError) return { error: e.message };
    if (e instanceof AccessDeniedError) return { error: ROLE_MESSAGE };
    throw e;
  }
  refresh();
  return message ? { message } : {};
}

const text = (form: FormData, name: string) => String(form.get(name) ?? "");
/** A 1-5 rating from a form; "" means not relevant (null). */
function rating(form: FormData, name: string): number | null {
  const v = text(form, name);
  return v === "" ? null : Number(v);
}

export async function proposeAllAction(acquisitionId: string, _prev: ActionState): Promise<ActionState> {
  const user = await getCurrentUser();
  return handle(async () => {
    const { done, skipped } = await proposeFromAllDocuments(user.id, acquisitionId);
    if (done.length === 0 && skipped.length === 0) return "Every document has already been through assessment proposals.";
    const parts = [];
    if (done.length) parts.push(`Proposed from: ${done.join(", ")}.`);
    if (skipped.length) parts.push(`Skipped: ${skipped.map((s) => s.title).join(", ")} (no recorded AI answer for these documents).`);
    return parts.join(" ");
  });
}

export async function approveRecordAction(acquisitionId: string, kind: "thesis" | "finding", id: string, _prev: ActionState): Promise<ActionState> {
  const user = await getCurrentUser();
  return handle(() => (kind === "thesis" ? approveThesisItem(user.id, acquisitionId, id) : approveFinding(user.id, acquisitionId, id)));
}

/** Approve the ticked thesis items, findings or risks. The ids come from checkboxes; the server re-checks each. */
export async function approveTickedAction(acquisitionId: string, kind: "thesis" | "finding" | "risk", _prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  return handle(async () => {
    const n = await approveRecords(user.id, acquisitionId, kind, form.getAll("id").map(String));
    return `Approved ${n} ${n === 1 ? "record" : "records"}.`;
  });
}

export async function rejectRecordAction(acquisitionId: string, kind: RecordKind, id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  return handle(() => rejectAssessmentRecord(user.id, acquisitionId, kind, id, text(form, "reason")));
}

export async function approveRiskAction(acquisitionId: string, id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  if (form.get("mode") !== "edit") return handle(() => approveRisk(user.id, acquisitionId, id));
  const keys: ImpactKey[] = ["financial", "operational", "legal", "technology", "reputation", "people", "strategic"];
  const impacts = Object.fromEntries(keys.map((k) => [k, rating(form, `impact_${k}`)])) as Record<ImpactKey, number | null>;
  return handle(() =>
    approveRisk(user.id, acquisitionId, id, {
      likelihood: Number(text(form, "likelihood")),
      urgency: Number(text(form, "urgency")),
      impacts,
      mitigation: text(form, "mitigation"),
      reason: text(form, "reason"),
    }),
  );
}

export async function approveMaturityAction(acquisitionId: string, id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  return handle(() =>
    approveMaturity(user.id, acquisitionId, id, {
      currentLevel: rating(form, "currentLevel"),
      targetLevel: Number(text(form, "targetLevel")),
      targetReason: text(form, "targetReason"),
    }),
  );
}

export async function startDueDiligenceAction(acquisitionId: string, _prev: ActionState): Promise<ActionState> {
  const user = await getCurrentUser();
  return handle(async () => `Added ${await startDueDiligence(user.id, acquisitionId)} questions.`);
}

export async function answerQuestionAction(acquisitionId: string, id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  return handle(() => answerQuestion(user.id, acquisitionId, id, { answer: text(form, "answer"), factIds: form.getAll("factIds").map(String) }));
}

export async function acceptAnswerAction(acquisitionId: string, id: string, _prev: ActionState): Promise<ActionState> {
  const user = await getCurrentUser();
  return handle(() => acceptAnswer(user.id, acquisitionId, id));
}

export async function notApplicableAction(acquisitionId: string, id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  return handle(() => markNotApplicable(user.id, acquisitionId, id, text(form, "reason")));
}

export async function assignQuestionAction(acquisitionId: string, id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  const due = text(form, "dueDate");
  return handle(() => assignQuestion(user.id, acquisitionId, id, { ownerId: text(form, "ownerId") || null, dueDate: due ? new Date(`${due}T00:00:00Z`) : null }));
}
