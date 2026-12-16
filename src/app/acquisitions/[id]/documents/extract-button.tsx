"use client";

import { useActionState } from "react";
import { Sparkles } from "lucide-react";
import { extractFactsAction, type FormState } from "@/modules/documents/actions";
import { Button } from "@/components/ui/button";

/** Runs AI extraction for one document. Shows a plain message if it can't (for example, no API key). */
export function ExtractButton({
  acquisitionId,
  versionId,
  again,
  spreadsheet,
}: {
  acquisitionId: string;
  versionId: string;
  again: boolean;
  /** Spreadsheets are read by code (no AI), so the button says so. */
  spreadsheet: boolean;
}) {
  const label = spreadsheet ? (again ? "Read figures again" : "Read figures") : again ? "Extract again" : "Extract facts";
  const [state, formAction, pending] = useActionState<FormState>(
    extractFactsAction.bind(null, acquisitionId, versionId),
    {},
  );
  return (
    <form action={formAction} className="flex flex-col items-end gap-1">
      <Button type="submit" variant={again ? "secondary" : "primary"} disabled={pending}>
        <Sparkles className="size-4" aria-hidden />
        {pending ? (spreadsheet ? "Reading…" : "Extracting… (about a minute)") : label}
      </Button>
      {state.error && (
        <p role="alert" className="max-w-sm text-right text-xs text-critical">
          {state.error}
        </p>
      )}
    </form>
  );
}
