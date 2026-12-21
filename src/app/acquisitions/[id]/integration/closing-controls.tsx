"use client";

import { useActionState, useState } from "react";
import type { ActionState } from "@/modules/assessment/actions";
import {
  acknowledgeHandoverAction,
  approvePlanAction,
  decideDateChangeAction,
  startReadinessAction,
  updateReadinessAction,
} from "@/modules/planning/actions";
import { Button } from "@/components/ui/button";

/** Forms for Day 1 readiness, date changes, the handover and plan approval. The server re-checks every rule. */
const input =
  "mt-1 w-full rounded-lg border border-line bg-card px-3 py-2 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-50";
const label = "text-sm font-medium text-ink";

function Feedback({ state }: { state: ActionState }) {
  if (state.error) return <p role="alert" className="mt-2 text-sm text-critical">{state.error}</p>;
  if (state.message) return <p role="status" className="mt-2 text-sm text-good">{state.message}</p>;
  return null;
}

export function StartReadiness({ acquisitionId }: { acquisitionId: string }) {
  const [state, action, pending] = useActionState<ActionState>(startReadinessAction.bind(null, acquisitionId), {});
  return (
    <form action={action}>
      <Button type="submit" disabled={pending}>{pending ? "Adding…" : "Start the Day 1 checklist"}</Button>
      <Feedback state={state} />
    </form>
  );
}

export type ReadinessValues = {
  title: string;
  status: string;
  ownerRole: string | null;
  dueDay: number;
  evidence: string | null;
  contingency: string | null;
  escalation: string | null;
  statusReason: string | null;
};

export function ReadinessEditor({ acquisitionId, id, values, statuses }: { acquisitionId: string; id: string; values: ReadinessValues; statuses: { key: string; label: string }[] }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<ActionState, FormData>(async (prev, form) => {
    const r = await updateReadinessAction(acquisitionId, id, prev, form);
    if (!r.error) setOpen(false);
    return r;
  }, {});
  if (!open) {
    return (
      <div className="mt-2">
        <Button type="button" variant="secondary" onClick={() => setOpen(true)} aria-label={`Update ${values.title}`}>Update</Button>
        <Feedback state={state} />
      </div>
    );
  }
  return (
    <form action={action} className="mt-3 grid gap-3 rounded-lg bg-surface p-4">
      <div className="grid gap-3 md:grid-cols-3">
        <label className={label}>
          Status
          <select name="status" defaultValue={values.status} className={input}>
            {statuses.map((s) => (
              <option key={s.key} value={s.key}>{s.label}</option>
            ))}
          </select>
        </label>
        <label className={label}>
          Owner
          <input name="ownerRole" defaultValue={values.ownerRole ?? ""} className={input} />
        </label>
        <label className={label}>
          Deadline (days from completion)
          <input name="dueDay" type="number" min={-90} max={30} defaultValue={values.dueDay} required className={input} />
        </label>
      </div>
      <label className={label}>
        Evidence (what shows it is ready)
        <input name="evidence" defaultValue={values.evidence ?? ""} className={input} />
      </label>
      <div className="grid gap-3 md:grid-cols-2">
        <label className={label}>
          Contingency
          <input name="contingency" defaultValue={values.contingency ?? ""} className={input} />
        </label>
        <label className={label}>
          Escalation route
          <input name="escalation" defaultValue={values.escalation ?? ""} className={input} />
        </label>
      </div>
      <label className={label}>
        Reason (needed if blocked or not applicable)
        <input name="statusReason" defaultValue={values.statusReason ?? ""} className={input} />
      </label>
      <Feedback state={state} />
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save"}</Button>
        <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
    </form>
  );
}

export function DateChangeDecision({ acquisitionId, id }: { acquisitionId: string; id: string }) {
  const [acceptState, accept, accepting] = useActionState<ActionState>(decideDateChangeAction.bind(null, acquisitionId, id, true), {});
  const [rejectState, reject, rejecting] = useActionState<ActionState>(decideDateChangeAction.bind(null, acquisitionId, id, false), {});
  return (
    <div className="mt-3">
      <div className="flex gap-2">
        <form action={accept}><Button type="submit" disabled={accepting}>{accepting ? "Accepting…" : "Accept new dates"}</Button></form>
        <form action={reject}><Button type="submit" variant="secondary" disabled={rejecting}>{rejecting ? "Rejecting…" : "Keep current dates"}</Button></form>
      </div>
      <Feedback state={acceptState} />
      <Feedback state={rejectState} />
    </div>
  );
}

export function AcknowledgeHandover({ acquisitionId, again }: { acquisitionId: string; again: boolean }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(acknowledgeHandoverAction.bind(null, acquisitionId), {});
  return (
    <form action={action} className="grid gap-3">
      <label className={label}>
        Note (optional)
        <input name="note" className={input} />
      </label>
      <div>
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : again ? "Acknowledge the updated handover" : "Acknowledge handover"}</Button>
      </div>
      <Feedback state={state} />
    </form>
  );
}

export function ApprovePlan({ acquisitionId, ready }: { acquisitionId: string; ready: boolean }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(approvePlanAction.bind(null, acquisitionId), {});
  return (
    <form action={action} className="grid gap-3">
      <label className={label}>
        Note (optional)
        <input name="note" className={input} />
      </label>
      <div>
        <Button type="submit" disabled={pending || !ready} title={ready ? undefined : "Gates 1 to 6 must pass first"}>
          {pending ? "Approving…" : "Approve the 100-day plan"}
        </Button>
      </div>
      <Feedback state={state} />
    </form>
  );
}
