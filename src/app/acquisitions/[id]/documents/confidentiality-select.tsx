"use client";

import { useActionState } from "react";
import type { Confidentiality } from "@/generated/prisma/enums";
import type { ActionState } from "@/modules/assessment/actions";
import { setConfidentialityAction } from "@/modules/team/actions";
import { CONFIDENTIALITY_LABELS } from "@/security/stage-permissions";

/** Who may see this document. Changing it saves straight away and is written to the audit trail. */
export function ConfidentialitySelect({ acquisitionId, documentId, title, value }: { acquisitionId: string; documentId: string; title: string; value: Confidentiality }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(setConfidentialityAction.bind(null, acquisitionId, documentId), {});
  return (
    <form action={action} className="mt-2 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
      <label htmlFor={`conf-${documentId}`}>Who can see it:</label>
      <select
        id={`conf-${documentId}`}
        name="confidentiality"
        defaultValue={value}
        aria-label={`Who can see ${title}`}
        disabled={pending}
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
        className="rounded-md border border-line bg-card px-2 py-1 text-xs text-ink"
      >
        {(Object.keys(CONFIDENTIALITY_LABELS) as Confidentiality[]).map((level) => (
          <option key={level} value={level}>{CONFIDENTIALITY_LABELS[level]}</option>
        ))}
      </select>
      {state.error && <span role="alert" className="text-critical">{state.error}</span>}
      {state.message && !pending && <span role="status" className="text-good">{state.message}</span>}
    </form>
  );
}
