"use client";

import { useActionState, useState } from "react";
import { approveFactAction, editFactAction, rejectFactAction, type ReviewState } from "@/modules/knowledge-base/actions";
import { Button } from "@/components/ui/button";

const inputClass =
  "mt-1 w-full rounded-lg border border-line bg-card px-3 py-2 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-50";

type Props = {
  acquisitionId: string;
  factId: string;
  fieldLabel: string;
  numeric: boolean;
  canApprove: boolean;
  initial: { valueText: string; valueNumber: string; period: string };
};

/** Approve, edit or reject one proposed fact. The server re-checks everything; these buttons only ask. */
export function FactActions({ acquisitionId, factId, fieldLabel, numeric, canApprove, initial }: Props) {
  const [mode, setMode] = useState<"idle" | "edit" | "reject">("idle");
  const [approveState, approve, approving] = useActionState<ReviewState>(approveFactAction.bind(null, acquisitionId, factId), {});
  const [editState, edit, editing] = useActionState<ReviewState, FormData>(editFactAction.bind(null, acquisitionId, factId), {});
  const [rejectState, reject, rejecting] = useActionState<ReviewState, FormData>(rejectFactAction.bind(null, acquisitionId, factId), {});

  if (mode === "edit") {
    return (
      <form action={edit} className="mt-3 grid gap-3 rounded-lg bg-surface p-4" aria-label={`Edit ${fieldLabel}`}>
        <label className="text-sm font-medium text-ink">
          Value as it should read
          <input name="valueText" defaultValue={initial.valueText} required className={inputClass} />
        </label>
        <div className="grid gap-3 md:grid-cols-2">
          {numeric && (
            <label className="text-sm font-medium text-ink">
              Number (for calculations)
              <input name="valueNumber" defaultValue={initial.valueNumber} inputMode="decimal" className={inputClass} />
            </label>
          )}
          <label className="text-sm font-medium text-ink">
            Period (for example FY2025)
            <input name="period" defaultValue={initial.period} className={inputClass} />
          </label>
        </div>
        <label className="text-sm font-medium text-ink">
          Reason for the change (recorded in the audit trail)
          <input name="reason" required className={inputClass} />
        </label>
        {editState.error && <p className="text-sm text-critical">{editState.error}</p>}
        <div className="flex gap-2">
          <Button type="submit" disabled={editing}>
            {editing ? "Saving…" : "Save and approve"}
          </Button>
          <Button type="button" variant="secondary" onClick={() => setMode("idle")}>
            Cancel
          </Button>
        </div>
      </form>
    );
  }

  if (mode === "reject") {
    return (
      <form action={reject} className="mt-3 grid gap-3 rounded-lg bg-surface p-4" aria-label={`Reject ${fieldLabel}`}>
        <label className="text-sm font-medium text-ink">
          Why is this fact wrong or not usable?
          <input name="reason" required className={inputClass} />
        </label>
        {rejectState.error && <p className="text-sm text-critical">{rejectState.error}</p>}
        <div className="flex gap-2">
          <Button type="submit" disabled={rejecting}>
            {rejecting ? "Rejecting…" : "Reject fact"}
          </Button>
          <Button type="button" variant="secondary" onClick={() => setMode("idle")}>
            Cancel
          </Button>
        </div>
      </form>
    );
  }

  return (
    <div className="mt-3">
      <div className="flex flex-wrap gap-2">
        <form action={approve}>
          <Button type="submit" disabled={approving || !canApprove} title={canApprove ? undefined : "The quote wasn't found on the page"}>
            {approving ? "Approving…" : "Approve"}
          </Button>
        </form>
        <Button type="button" variant="secondary" disabled={!canApprove} onClick={() => setMode("edit")}>
          Edit and approve
        </Button>
        <Button type="button" variant="secondary" onClick={() => setMode("reject")}>
          Reject
        </Button>
      </div>
      {approveState.error && <p className="mt-2 text-sm text-critical">{approveState.error}</p>}
    </div>
  );
}
