"use client";

import { useActionState } from "react";
import { Sparkles } from "lucide-react";
import { extractFactsAction, type FormState } from "@/modules/documents/actions";
import { Button } from "@/components/ui/button";

/** Runs AI extraction for one document. Shows a plain message if it can't (for example, no API key). */
export function ExtractButton({ acquisitionId, versionId, again }: { acquisitionId: string; versionId: string; again: boolean }) {
  const [state, formAction, pending] = useActionState<FormState>(
    extractFactsAction.bind(null, acquisitionId, versionId),
    {},
  );
  return (
    <form action={formAction} className="flex flex-col items-end gap-1">
      <Button type="submit" variant={again ? "secondary" : "primary"} disabled={pending}>
        <Sparkles className="size-4" aria-hidden />
        {pending ? "Extracting… (about a minute)" : again ? "Extract again" : "Extract facts"}
      </Button>
      {state.error && (
        <p role="alert" className="max-w-sm text-right text-xs text-critical">
          {state.error}
        </p>
      )}
    </form>
  );
}
