"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { getCurrentUser } from "@/security/session";
import { AccessDeniedError } from "@/security/access";
import { AiNotConfiguredError, AiOutputError } from "@/ai";
import { runExtraction } from "@/modules/knowledge-base/extraction";
import { TemplateNotRecognisedError } from "@/modules/knowledge-base/financial-template";
import { uploadDocument, UploadRejectedError } from "./service";

export type FormState = { error?: string; message?: string };

/** "Upload document" form. The acquisition id is bound on the server page, not taken from the browser form. */
export async function uploadDocumentAction(acquisitionId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a PDF, Word or Excel file to upload." };
  const title = String(formData.get("title") ?? "").trim() || file.name.replace(/\.(pdf|docx|xlsx)$/i, "");

  try {
    await uploadDocument(user.id, acquisitionId, {
      title,
      fileName: file.name,
      data: new Uint8Array(await file.arrayBuffer()),
    });
  } catch (e) {
    if (e instanceof UploadRejectedError) return { error: e.message };
    if (e instanceof AccessDeniedError) return { error: "Only Integration Managers and Portfolio Directors can upload documents." };
    throw e;
  }
  refresh();
  return { message: `Uploaded "${title}".` };
}

/** "Extract facts" button. On success, opens the review screen for that document. */
export async function extractFactsAction(acquisitionId: string, versionId: string, _prev: FormState): Promise<FormState> {
  const user = await getCurrentUser();
  try {
    await runExtraction(user.id, acquisitionId, versionId);
  } catch (e) {
    if (e instanceof AiNotConfiguredError) return { error: e.message };
    if (e instanceof TemplateNotRecognisedError) return { error: e.message };
    if (e instanceof AiOutputError) return { error: `The AI response was not usable: ${e.message}` };
    if (e instanceof AccessDeniedError) return { error: "Only Integration Managers and Portfolio Directors can run extraction." };
    // Network or API errors: recorded on the run as FAILED; show a plain message without internals.
    console.error("Extraction failed", e instanceof Error ? e.message : e);
    return { error: "Extraction failed. The run has been recorded as failed; check the server log, then try again." };
  }
  redirect(`/acquisitions/${acquisitionId}/documents/${versionId}`);
}
