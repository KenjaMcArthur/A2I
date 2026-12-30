"use server";

import { refresh } from "next/cache";
import type { CaseCheckStatus, CaseDirection, DriftChoice } from "@/generated/prisma/enums";
import type { ActionState } from "@/modules/assessment/actions";
import { parseNumberInput } from "@/modules/knowledge-base/values";
import { AccessDeniedError } from "@/security/access";
import { getCurrentUser } from "@/security/session";
import { CaseError } from "./access";
import { checkAssumption, decideDrift, linkActivity, lockCase, recordReading, saveCaseDraft } from "./service";

/** Server actions for the Investment case tab. The services re-check the person's role and every rule. */
async function handle(run: (userId: string) => Promise<string | void>): Promise<ActionState> {
  const user = await getCurrentUser();
  let message: string | void;
  try {
    message = await run(user.id);
  } catch (e) {
    if (e instanceof CaseError) return { error: e.message };
    if (e instanceof AccessDeniedError) return { error: "Your role on this acquisition can't do this." };
    throw e;
  }
  refresh();
  return message ? { message } : {};
}

const text = (form: FormData, name: string) => String(form.get(name) ?? "");

function numberFrom(form: FormData, name: string, what: string): number | null {
  const n = parseNumberInput(text(form, name));
  if (n === "invalid") throw new CaseError(`${what} isn't a number A2IK can read. Try 1,394,000 or 92.`);
  return n;
}

function dateFrom(form: FormData, name: string): Date | null {
  const value = text(form, name);
  if (!value) return null;
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) throw new CaseError("Enter a valid date.");
  return date;
}

export async function saveCaseDraftAction(acquisitionId: string, thesisItemId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  return handle((userId) =>
    saveCaseDraft(userId, acquisitionId, thesisItemId, {
      wording: text(form, "wording"),
      fieldKey: text(form, "fieldKey"),
      unit: text(form, "unit"),
      direction: (text(form, "direction") || null) as CaseDirection | null,
      startValue: numberFrom(form, "startValue", "The starting value"),
      targetValue: numberFrom(form, "targetValue", "The number"),
      dueOn: dateFrom(form, "dueOn"),
      ownerId: text(form, "ownerId") || null,
    }),
  );
}

export async function lockCaseAction(acquisitionId: string, shownHash: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  return handle(async (userId) => {
    const v = await lockCase(userId, acquisitionId, shownHash, text(form, "reason"));
    return `Version ${v.version} is locked.`;
  });
}

export async function checkAssumptionAction(acquisitionId: string, thesisItemId: string, shownKey: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  return handle((userId) => checkAssumption(userId, acquisitionId, thesisItemId, shownKey, { status: text(form, "status") as CaseCheckStatus, evidence: form.getAll("evidence").map(String), note: text(form, "note") }));
}

export async function decideDriftAction(acquisitionId: string, driftKey: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  return handle((userId) => decideDrift(userId, acquisitionId, driftKey, { choice: text(form, "choice") as DriftChoice, reason: text(form, "reason") }));
}

export async function linkActivityAction(acquisitionId: string, activityId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const [sourceType = "", sourceId = ""] = text(form, "serves").split(":");
  return handle((userId) => linkActivity(userId, acquisitionId, activityId, sourceType, sourceId));
}

export async function recordReadingAction(acquisitionId: string, thesisItemId: string, shownMeasure: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  return handle((userId) =>
    recordReading(userId, acquisitionId, thesisItemId, shownMeasure, {
      day: Number(text(form, "day")),
      value: numberFrom(form, "value", "The figure"),
      asOf: dateFrom(form, "asOf"),
      source: text(form, "source"),
      note: text(form, "note"),
    }),
  );
}
