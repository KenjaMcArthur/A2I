"use server";

import { refresh } from "next/cache";
import { AiNotConfiguredError, AiOutputError } from "@/ai";
import type { FinancialItemKind } from "@/generated/prisma/enums";
import type { ActionState } from "@/modules/assessment/actions";
import { AccessDeniedError } from "@/security/access";
import { getCurrentUser } from "@/security/session";
import { addAdjustment, AdjustmentError, approveAdjustment, proposeAdjustments, rejectAdjustment } from "./adjustments";
import { parseNumberInput } from "./values";

/** Server actions for adjustments and debt-like items. The services re-check the person's role and every rule. */
async function handle(run: () => Promise<string | void>): Promise<ActionState> {
  let message: string | void;
  try {
    message = await run();
  } catch (e) {
    if (e instanceof AdjustmentError || e instanceof AiNotConfiguredError || e instanceof AiOutputError) return { error: e.message };
    if (e instanceof AccessDeniedError) return { error: "Your role on this acquisition can't do this." };
    throw e;
  }
  refresh();
  return message ? { message } : {};
}

const text = (form: FormData, name: string) => String(form.get(name) ?? "");

function amount(form: FormData, name: string): number | null {
  const n = parseNumberInput(text(form, name));
  if (n === "invalid") throw new AdjustmentError("Enter the amounts as numbers, for example 50,000.");
  return n;
}
function requiredAmount(form: FormData, name: string): number {
  const n = amount(form, name);
  if (n === null) throw new AdjustmentError("Enter the supported amount. Use 0 if nothing is accepted.");
  return n;
}

export async function proposeAdjustmentsAction(acquisitionId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  return handle(async () => {
    const r = await proposeAdjustments(user.id, acquisitionId, text(form, "versionId"));
    return `${r.items} item${r.items === 1 ? "" : "s"} proposed${r.unverified ? `, ${r.unverified} with a quote or amount that couldn't be found` : ""}. Review each one.`;
  });
}

export async function addAdjustmentAction(acquisitionId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  return handle(async () => {
    await addAdjustment(user.id, acquisitionId, {
      kind: text(form, "kind") as FinancialItemKind,
      title: text(form, "title"),
      period: text(form, "period"),
      sellersAmount: amount(form, "sellersAmount"),
      supportedAmount: requiredAmount(form, "supportedAmount"),
      reason: text(form, "reason"),
      versionId: text(form, "versionId"),
      quote: text(form, "quote"),
    });
    return "Added as a proposal. Approve it to include it in the totals.";
  });
}

export async function approveAdjustmentAction(acquisitionId: string, id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  return handle(() => approveAdjustment(user.id, acquisitionId, id, form.get("mode") === "edit" ? { supportedAmount: requiredAmount(form, "supportedAmount"), note: text(form, "note") } : undefined));
}

export async function rejectAdjustmentAction(acquisitionId: string, id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  return handle(() => rejectAdjustment(user.id, acquisitionId, id, text(form, "reason")));
}
