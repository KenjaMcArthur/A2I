import { refresh } from "next/cache";
import { AiNotConfiguredError, AiOutputError } from "@/ai";
import type { ActionState } from "@/modules/assessment/actions";
import { parseNumberInput } from "@/modules/knowledge-base/values";
import { AccessDeniedError } from "@/security/access";
import { getCurrentUser } from "@/security/session";
import { PeopleError } from "./access";

/** Run a People page service and turn a broken rule into a message. Shared by actions.ts and change-actions.ts. */
export async function handle(run: (userId: string) => Promise<string | void>): Promise<ActionState> {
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

export const text = (form: FormData, name: string) => String(form.get(name) ?? "");

export function wholeNumber(form: FormData, name: string, what: string): number | null {
  const n = parseNumberInput(text(form, name));
  if (n === "invalid" || (n !== null && !Number.isInteger(n))) throw new PeopleError(`Enter ${what} as a whole number.`);
  return n;
}

export function dateFrom(form: FormData, name: string): Date | null {
  const value = text(form, name);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
}
