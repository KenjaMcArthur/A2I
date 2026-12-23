"use server";

import { refresh } from "next/cache";
import { getCurrentUser } from "@/security/session";
import { AccessDeniedError } from "@/security/access";
import { parseNumberInput } from "./values";
import { approveFact, approveFacts, editAndApproveFact, rejectFact, ReviewRejectedError } from "./review";

export type ReviewState = { error?: string; message?: string };

async function handle(run: () => Promise<unknown>): Promise<ReviewState> {
  try {
    await run();
  } catch (e) {
    if (e instanceof ReviewRejectedError) return { error: e.message };
    if (e instanceof AccessDeniedError) return { error: "Only Integration Managers and Portfolio Directors can review facts." };
    throw e;
  }
  refresh();
  return {};
}

export async function approveFactAction(acquisitionId: string, factId: string, _prev: ReviewState): Promise<ReviewState> {
  const user = await getCurrentUser();
  return handle(() => approveFact(user.id, acquisitionId, factId));
}

export async function editFactAction(acquisitionId: string, factId: string, _prev: ReviewState, formData: FormData): Promise<ReviewState> {
  const user = await getCurrentUser();
  const valueNumber = parseNumberInput(String(formData.get("valueNumber") ?? ""));
  if (valueNumber === "invalid") return { error: "The number could not be read. Use digits, for example 5200000 or 5.2m." };
  return handle(() =>
    editAndApproveFact(user.id, acquisitionId, factId, {
      valueText: String(formData.get("valueText") ?? ""),
      valueNumber,
      period: String(formData.get("period") ?? ""),
      reason: String(formData.get("reason") ?? ""),
    }),
  );
}

export async function rejectFactAction(acquisitionId: string, factId: string, _prev: ReviewState, formData: FormData): Promise<ReviewState> {
  const user = await getCurrentUser();
  return handle(() => rejectFact(user.id, acquisitionId, factId, String(formData.get("reason") ?? "")));
}

/** Approve the ticked facts. The ids come from checkboxes; the server re-checks every one. */
export async function approveFactsAction(acquisitionId: string, _prev: ReviewState, formData: FormData): Promise<ReviewState> {
  const user = await getCurrentUser();
  let approved = 0;
  const state = await handle(async () => {
    approved = await approveFacts(user.id, acquisitionId, formData.getAll("id").map(String));
  });
  return state.error ? state : { message: `Approved ${approved} ${approved === 1 ? "fact" : "facts"}.` };
}
