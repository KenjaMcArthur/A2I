"use client";

import { useActionState, useState } from "react";
import { Trash2 } from "lucide-react";
import { deleteDocumentAction } from "@/modules/documents/actions";

/** Typing the title is the confirmation; the button stays disabled until it matches. The server checks it again. */
export function DeleteDocumentForm({ acquisitionId, versionId, title }: { acquisitionId: string; versionId: string; title: string }) {
  const [typed, setTyped] = useState("");
  const [state, formAction, pending] = useActionState(deleteDocumentAction.bind(null, acquisitionId, versionId), {});
  const matches = typed.trim() === title.trim();
  return (
    <form action={formAction} className="flex flex-col gap-3">
      <label htmlFor="confirmText" className="text-sm font-medium text-ink">
        To confirm, type the document title: <strong>{title}</strong>
      </label>
      <input
        id="confirmText"
        name="confirmText"
        autoComplete="off"
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
        className="w-full max-w-md rounded-lg border border-line bg-card px-3 py-2 text-sm outline-none focus:border-critical focus:ring-2 focus:ring-critical/10"
      />
      <div>
        <button
          type="submit"
          disabled={!matches || pending}
          className="inline-flex items-center gap-2 rounded-lg bg-critical px-4 py-2 text-sm font-medium text-white hover:bg-critical/90 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Trash2 className="size-4" aria-hidden />
          {pending ? "Deleting…" : "Delete permanently"}
        </button>
      </div>
      {state.error && (
        <p role="alert" className="text-sm text-critical">
          {state.error}
        </p>
      )}
    </form>
  );
}
