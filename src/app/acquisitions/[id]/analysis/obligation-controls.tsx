"use client";

import { useActionState, useState } from "react";
import type { ActionState } from "@/modules/assessment/actions";
import { acceptRiskAction, proposeObligationsAction, rejectObligationAction, validateObligationAction } from "@/modules/planning/actions";
import { Button } from "@/components/ui/button";

/**
 * Controls for obligations (validate or reject) and for the Portfolio Director's risk acceptance.
 * The server re-checks roles and rules; these forms only ask.
 */
const input =
  "mt-1 w-full rounded-lg border border-line bg-card px-3 py-2 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-50";
const label = "text-sm font-medium text-ink";

function Feedback({ state }: { state: ActionState }) {
  if (state.error) return <p role="alert" className="mt-2 text-sm text-critical">{state.error}</p>;
  if (state.message) return <p role="status" className="mt-2 text-sm text-good">{state.message}</p>;
  return null;
}

export function ProposeObligations({ acquisitionId, documents }: { acquisitionId: string; documents: { versionId: string; title: string; alreadyRead: boolean }[] }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(proposeObligationsAction.bind(null, acquisitionId), {});
  if (documents.length === 0) return <p className="text-sm text-ink-muted">Upload a transaction document (for example the draft SPA) first.</p>;
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <label className={label}>
        Document
        <select name="versionId" required defaultValue="" className={input}>
          <option value="" disabled>Choose a document…</option>
          {documents.map((d) => (
            <option key={d.versionId} value={d.versionId}>{d.title}{d.alreadyRead ? " (read before)" : ""}</option>
          ))}
        </select>
      </label>
      <Button type="submit" disabled={pending}>{pending ? "Reading…" : "Propose obligations"}</Button>
      <div className="basis-full"><Feedback state={state} /></div>
    </form>
  );
}

export function ObligationReview({ acquisitionId, id, title, verified, dueDay, ownerRole }: { acquisitionId: string; id: string; title: string; verified: boolean; dueDay: number | null; ownerRole: string | null }) {
  const [mode, setMode] = useState<"idle" | "edit" | "reject">("idle");
  const [state, validate, validating] = useActionState<ActionState, FormData>(validateObligationAction.bind(null, acquisitionId, id), {});
  const [rejectState, reject, rejecting] = useActionState<ActionState, FormData>(rejectObligationAction.bind(null, acquisitionId, id), {});

  if (mode === "reject") {
    return (
      <form action={reject} className="mt-3 grid gap-3 rounded-lg bg-surface p-4">
        <label className={label}>
          Why reject it? (kept in the audit trail)
          <input name="reason" required className={input} />
        </label>
        <Feedback state={rejectState} />
        <div className="flex gap-2">
          <Button type="submit" disabled={rejecting}>{rejecting ? "Rejecting…" : "Reject"}</Button>
          <Button type="button" variant="secondary" onClick={() => setMode("idle")}>Cancel</Button>
        </div>
      </form>
    );
  }
  if (mode === "edit") {
    return (
      <form action={validate} className="mt-3 grid gap-3 rounded-lg bg-surface p-4">
        <input type="hidden" name="mode" value="edit" />
        <div className="grid gap-3 md:grid-cols-2">
          <label className={label}>
            Deadline (days after completion; negative = before; empty = none)
            <input name="dueDay" type="number" defaultValue={dueDay ?? ""} className={input} />
          </label>
          <label className={label}>
            Owner
            <input name="ownerRole" defaultValue={ownerRole ?? ""} className={input} />
          </label>
        </div>
        <label className={label}>
          Why the change? (kept in the audit trail)
          <input name="note" required className={input} />
        </label>
        <Feedback state={state} />
        <div className="flex gap-2">
          <Button type="submit" disabled={validating}>{validating ? "Saving…" : "Save and validate"}</Button>
          <Button type="button" variant="secondary" onClick={() => setMode("idle")}>Cancel</Button>
        </div>
      </form>
    );
  }
  return (
    <div className="mt-3">
      <div className="flex flex-wrap gap-2">
        <form action={validate}>
          <Button type="submit" disabled={validating || !verified} aria-label={`Validate ${title}`} title={verified ? undefined : "A quote wasn't found in its source"}>
            {validating ? "Validating…" : "Validate"}
          </Button>
        </form>
        <Button type="button" variant="secondary" onClick={() => setMode("edit")} disabled={!verified}>Change deadline or owner</Button>
        <Button type="button" variant="secondary" onClick={() => setMode("reject")}>Reject</Button>
      </div>
      <Feedback state={state} />
    </div>
  );
}

export function AcceptRisk({ acquisitionId, id, title }: { acquisitionId: string; id: string; title: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<ActionState, FormData>(acceptRiskAction.bind(null, acquisitionId, id), {});
  if (!open) {
    return (
      <div className="mt-3">
        <Button type="button" variant="secondary" onClick={() => setOpen(true)} aria-label={`Accept risk ${title}`}>Accept this risk</Button>
        <Feedback state={state} />
      </div>
    );
  }
  return (
    <form action={action} className="mt-3 grid gap-3 rounded-lg bg-surface p-4">
      <p className="text-sm text-ink-muted">Accepting means the group knowingly carries this risk. It counts towards the &ldquo;risks mitigated or accepted&rdquo; approval gate.</p>
      <label className={label}>
        Why accept it? (kept in the audit trail)
        <input name="reason" required className={input} />
      </label>
      <Feedback state={state} />
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>{pending ? "Accepting…" : "Accept risk"}</Button>
        <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
    </form>
  );
}
