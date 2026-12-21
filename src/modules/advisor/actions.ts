"use server";

import { getCurrentUser } from "@/security/session";
import { AccessDeniedError } from "@/security/access";
import { ask, AskError, type AskResult } from "./ask";

/** Ask A2IK. Read-only: nothing is written to the database. */
export async function askAction(acquisitionId: string, question: string): Promise<{ result?: AskResult; error?: string }> {
  const user = await getCurrentUser();
  try {
    return { result: await ask(user.id, acquisitionId, question) };
  } catch (e) {
    if (e instanceof AskError) return { error: e.message };
    if (e instanceof AccessDeniedError) return { error: "Acquisition not found." };
    throw e;
  }
}
