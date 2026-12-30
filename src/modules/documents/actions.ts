"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { getCurrentUser } from "@/security/session";
import { AccessDeniedError } from "@/security/access";
import { AiNotConfiguredError, AiOutputError, NoRecordedAnswerError } from "@/ai";
import { runExtraction } from "@/modules/knowledge-base/extraction";
import { TemplateNotRecognisedError } from "@/modules/knowledge-base/workbook";
import { RetentionError } from "@/modules/acquisitions/retention";
import { deleteDocument, DocumentDeleteError } from "./delete";
import { uploadDocument, UploadRejectedError } from "./service";
import { VaultError } from "./vault";

export type FormState = { error?: string; message?: string };
export type UploadState = FormState & { versionId?: string };

/** "Upload document" form. The acquisition id is bound on the server page, not taken from the browser form. */
export async function uploadDocumentAction(acquisitionId: string, _prev: FormState, formData: FormData): Promise<UploadState> {
  const user = await getCurrentUser();
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a PDF, Word or Excel file to upload." };
  const title = String(formData.get("title") ?? "").trim() || file.name.replace(/\.(pdf|docx|xlsx)$/i, "");

  let versionId: string;
  try {
    const { version } = await uploadDocument(user.id, acquisitionId, {
      title,
      fileName: file.name,
      data: new Uint8Array(await file.arrayBuffer()),
    });
    versionId = version.id;
  } catch (e) {
    if (e instanceof UploadRejectedError || e instanceof VaultError) return { error: e.message };
    if (e instanceof AccessDeniedError) return { error: "Only Integration Managers and Portfolio Directors can upload documents." };
    throw e;
  }
  refresh();
  return { message: `Uploaded "${title}".`, versionId };
}

/** "Extract facts" button. On success, opens the review screen for that document. */
export async function extractFactsAction(acquisitionId: string, versionId: string, _prev: FormState): Promise<FormState> {
  const user = await getCurrentUser();
  try {
    await runExtraction(user.id, acquisitionId, versionId);
  } catch (e) {
    return { error: extractionErrorMessage(e) };
  }
  redirect(`/acquisitions/${acquisitionId}/documents/${versionId}`);
}

/**
 * "Extract all" on the Documents page: extracts one document and stays on the page, so the browser can go through
 * the list one document at a time. A document that can't be extracted returns its reason and doesn't stop the rest.
 */
export async function extractOneOfManyAction(acquisitionId: string, versionId: string): Promise<FormState> {
  const user = await getCurrentUser();
  try {
    const { created } = await runExtraction(user.id, acquisitionId, versionId);
    return { message: `${created} ${created === 1 ? "fact" : "facts"} to review.` };
  } catch (e) {
    return { error: extractionErrorMessage(e) };
  } finally {
    refresh();
  }
}

/** Plain words for why an extraction didn't work, without internals. */
function extractionErrorMessage(e: unknown): string {
  if (e instanceof NoRecordedAnswerError)
    return "No recorded AI answer exists for this document, so no facts were read from it (reading new documents needs a paid AI service). It is still stored and used by the other analyses.";
  if (e instanceof AiNotConfiguredError) return e.message;
  if (e instanceof TemplateNotRecognisedError) return e.message;
  if (e instanceof AiOutputError) return `The AI response was not usable: ${e.message}`;
  if (e instanceof AccessDeniedError) return "Only Integration Managers and Portfolio Directors can run extraction.";
  // Network or API errors: recorded on the run as FAILED; show a plain message without internals.
  console.error("Extraction failed", e instanceof Error ? e.message : e);
  return "Extraction failed. The run has been recorded as failed; check the server log, then try again.";
}

/** "Delete this document": the person has seen what rests on it and typed its title. */
export async function deleteDocumentAction(acquisitionId: string, versionId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  try {
    await deleteDocument(user.id, acquisitionId, versionId, String(formData.get("confirmText") ?? ""));
  } catch (e) {
    if (e instanceof DocumentDeleteError || e instanceof RetentionError) return { error: e.message };
    if (e instanceof AccessDeniedError) return { error: "Only an Integration Manager or Portfolio Director of this acquisition can delete documents." };
    throw e;
  }
  redirect(`/acquisitions/${acquisitionId}/documents`);
}
