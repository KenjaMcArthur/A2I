"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { getCurrentUser } from "@/security/session";
import { createAcquisitionSchema } from "./schema";
import { createAcquisition, DuplicateCodeNameError } from "./service";

export type CreateAcquisitionState = {
  errors?: Record<string, string[] | undefined>;
  message?: string;
  /** What the user typed, so the form can show it again after an error. */
  values?: Record<string, string>;
};

/** Form handler for "New acquisition". Validates on the server, never trusts the browser. */
export async function createAcquisitionAction(
  _prev: CreateAcquisitionState,
  formData: FormData,
): Promise<CreateAcquisitionState> {
  const user = await getCurrentUser();
  const values = Object.fromEntries(
    ["codeName", "targetName", "sector", "country", "currency"].map((k) => [k, String(formData.get(k) ?? "")]),
  );
  const parsed = createAcquisitionSchema.safeParse(values);
  if (!parsed.success) {
    return { errors: z.flattenError(parsed.error).fieldErrors, message: "Please correct the highlighted fields.", values };
  }

  let id: string;
  try {
    id = (await createAcquisition(user.id, parsed.data)).id;
  } catch (e) {
    if (e instanceof DuplicateCodeNameError) return { errors: { codeName: [e.message] }, values };
    throw e;
  }
  // The next step for a new acquisition is uploading its documents, so go straight there.
  redirect(`/acquisitions/${id}/documents`);
}
