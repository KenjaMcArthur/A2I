"use client";

import { useActionState } from "react";
import { Upload } from "lucide-react";
import { uploadDocumentAction, type FormState } from "@/modules/documents/actions";
import { Button } from "@/components/ui/button";

const inputClass =
  "mt-1.5 w-full rounded-lg border border-line bg-card px-3 py-2 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-50";

export function UploadForm({ acquisitionId }: { acquisitionId: string }) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(
    uploadDocumentAction.bind(null, acquisitionId),
    {},
  );
  return (
    <form action={formAction} className="grid gap-4 md:grid-cols-[1fr_1fr_auto] md:items-end">
      <div>
        <label htmlFor="title" className="block text-sm font-medium text-ink">
          Document title
        </label>
        <input id="title" name="title" placeholder="Information Memorandum" className={inputClass} />
      </div>
      <div>
        <label htmlFor="file" className="block text-sm font-medium text-ink">
          PDF, Word or Excel file (up to 20 MB)
        </label>
        <input id="file" name="file" type="file" accept="application/pdf,.pdf,.docx,.xlsx,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" required className={inputClass} />
      </div>
      <Button type="submit" disabled={pending}>
        <Upload className="size-4" aria-hidden />
        {pending ? "Uploading…" : "Upload"}
      </Button>
      <div className="md:col-span-3" aria-live="polite">
        {state.error && <p className="text-sm text-critical">{state.error}</p>}
        {state.message && <p className="text-sm text-good">{state.message}</p>}
      </div>
    </form>
  );
}
