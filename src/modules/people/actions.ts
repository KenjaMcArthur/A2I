"use server";

import { refresh } from "next/cache";
import { AiNotConfiguredError, AiOutputError } from "@/ai";
import type { RetentionStatus } from "@/generated/prisma/enums";
import type { ActionState } from "@/modules/assessment/actions";
import { parseNumberInput } from "@/modules/knowledge-base/values";
import { AccessDeniedError } from "@/security/access";
import { getCurrentUser } from "@/security/session";
import { PeopleError } from "./access";
import { assignCheck, recordAnswer, reopenCheck, startEmploymentChecks } from "./checks";
import { decideRetention, proposeRetention } from "./retention";
import { addKeyRole, proposeKeyRoles, rejectKeyRole, saveKeyRole, type KeyRoleValues } from "./roles";

/** Server actions for the People page. The services re-check the person's role and every rule. */
async function handle(run: (userId: string) => Promise<string | void>): Promise<ActionState> {
  const user = await getCurrentUser();
  let message: string | void;
  try {
    message = await run(user.id);
  } catch (e) {
    if (e instanceof PeopleError || e instanceof AiNotConfiguredError || e instanceof AiOutputError) return { error: e.message };
    if (e instanceof AccessDeniedError) return { error: "Your role on this acquisition can't do this." };
    throw e;
  }
  refresh();
  return message ? { message } : {};
}

const text = (form: FormData, name: string) => String(form.get(name) ?? "");

function wholeNumber(form: FormData, name: string, what: string): number | null {
  const n = parseNumberInput(text(form, name));
  if (n === "invalid" || (n !== null && !Number.isInteger(n))) throw new PeopleError(`Enter ${what} as a whole number.`);
  return n;
}

function dateFrom(form: FormData, name: string): Date | null {
  const value = text(form, name);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
}

function roleValues(form: FormData): KeyRoleValues {
  return {
    title: text(form, "title"),
    workstream: text(form, "workstream"),
    holderName: text(form, "holderName") || null,
    vacant: form.get("vacant") === "on",
    critical: form.get("critical") === "on",
    why: text(form, "why"),
    noticeMonths: wholeNumber(form, "noticeMonths", "the notice period"),
    standIn: text(form, "standIn") || null,
    leavesAfterMonths: wholeNumber(form, "leavesAfterMonths", "the leaving time"),
    handoverMonths: wholeNumber(form, "handoverMonths", "the handover time"),
    retention: text(form, "retention") as RetentionStatus,
  };
}

export async function proposeKeyRolesAction(acquisitionId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  return handle(async (userId) => {
    const r = await proposeKeyRoles(userId, acquisitionId, text(form, "versionId"));
    const parts = [
      `${r.added} new ${r.added === 1 ? "role" : "roles"} proposed`,
      ...(r.extended ? [`${r.extended} waiting ${r.extended === 1 ? "role" : "roles"} added to`] : []),
      ...(r.alreadyApproved ? [`${r.alreadyApproved} already approved and left alone`] : []),
      ...(r.unverified ? [`${r.unverified} with a quote, number or name that couldn't be found`] : []),
    ];
    return `${parts.join(", ")}. Review each one.`;
  });
}

export async function addKeyRoleAction(acquisitionId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  return handle(async (userId) => {
    const source =
      text(form, "source") === "document"
        ? { kind: "document" as const, versionId: text(form, "versionId"), quote: text(form, "quote") }
        : { kind: "statement" as const, statedBy: text(form, "statedBy"), statedOn: dateFrom(form, "statedOn") };
    await addKeyRole(userId, acquisitionId, roleValues(form), source);
    return "Added as a proposal. Approve it to include it in the plan.";
  });
}

export async function saveKeyRoleAction(acquisitionId: string, id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  return handle((userId) => saveKeyRole(userId, acquisitionId, id, form.get("mode") === "edit" ? { values: roleValues(form), reason: text(form, "reason") } : undefined));
}

export async function rejectKeyRoleAction(acquisitionId: string, id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  return handle((userId) => rejectKeyRole(userId, acquisitionId, id, text(form, "reason")));
}

export async function proposeRetentionAction(acquisitionId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  return handle(async (userId) => {
    const totalCostGbp = wholeNumber(form, "totalCost", "the total cost");
    await proposeRetention(userId, acquisitionId, { title: text(form, "title"), terms: text(form, "terms"), totalCostGbp: totalCostGbp ?? 0, roleIds: form.getAll("roleIds").map(String) });
    return "Proposed. The Portfolio Director decides.";
  });
}

export async function decideRetentionAction(acquisitionId: string, id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  return handle((userId) => decideRetention(userId, acquisitionId, id, text(form, "decision") === "APPROVED" ? "APPROVED" : "REJECTED", text(form, "note")));
}

export async function startChecksAction(acquisitionId: string): Promise<ActionState> {
  return handle(async (userId) => {
    await startEmploymentChecks(userId, acquisitionId);
  });
}

export async function assignCheckAction(acquisitionId: string, id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  return handle(async (userId) => {
    const dueDay = wholeNumber(form, "dueDay", "the deadline");
    if (dueDay === null) throw new PeopleError("Enter the deadline as days from completion.");
    await assignCheck(userId, acquisitionId, id, { ownerId: text(form, "ownerId") || null, dueDay });
  });
}

export async function recordAnswerAction(acquisitionId: string, id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  return handle((userId) => recordAnswer(userId, acquisitionId, id, { answer: text(form, "answer"), answeredBy: text(form, "answeredBy"), answeredOn: dateFrom(form, "answeredOn") }));
}

export async function reopenCheckAction(acquisitionId: string, id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  return handle((userId) => reopenCheck(userId, acquisitionId, id, text(form, "reason")));
}
