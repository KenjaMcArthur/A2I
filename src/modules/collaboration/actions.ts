"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { getCurrentUser } from "@/security/session";
import { AccessDeniedError } from "@/security/access";
import type { ActionState } from "@/modules/assessment/actions";
import { isRecordType } from "./records";
import { addComment, CollaborationError, completeReview, markAllNotificationsRead, requestReview } from "./service";

async function run(work: () => Promise<string>): Promise<ActionState> {
  try {
    const message = await work();
    refresh();
    return { message };
  } catch (e) {
    if (e instanceof CollaborationError) return { error: e.message };
    if (e instanceof AccessDeniedError) return { error: "Acquisition not found or access denied." };
    throw e;
  }
}

export async function addCommentAction(acquisitionId: string, type: string, id: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!isRecordType(type)) return { error: "Record not found." };
  const mentions = formData.getAll("mention").map(String);
  return run(async () => {
    await addComment(user.id, acquisitionId, type, id, String(formData.get("body") ?? ""), mentions);
    return mentions.length ? `Comment added; ${mentions.length === 1 ? "1 person" : `${mentions.length} people`} notified.` : "Comment added.";
  });
}

export async function requestReviewAction(acquisitionId: string, type: string, id: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!isRecordType(type)) return { error: "Record not found." };
  const due = String(formData.get("dueOn") ?? "");
  const dueOn = /^\d{4}-\d{2}-\d{2}$/.test(due) ? new Date(`${due}T00:00:00Z`) : null;
  return run(async () => {
    const name = await requestReview(user.id, acquisitionId, type, id, { assigneeId: String(formData.get("assigneeId") ?? ""), dueOn, note: String(formData.get("note") ?? "") });
    return `Asked ${name} to review this.`;
  });
}

export async function completeReviewAction(acquisitionId: string, requestId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  return run(async () => {
    await completeReview(user.id, acquisitionId, requestId, String(formData.get("doneNote") ?? ""));
    return "Marked as reviewed.";
  });
}

export async function markAllReadAction() {
  const user = await getCurrentUser();
  await markAllNotificationsRead(user.id);
  redirect("/notifications");
}
