"use client";

import { useActionState, useState } from "react";
import { Wand2 } from "lucide-react";
import type { ActionState } from "@/modules/assessment/actions";
import {
  addActivityAction,
  addDependencyAction,
  addMandateFromLibraryAction,
  addMandateItemAction,
  decideMandateAction,
  decideTomAction,
  editActivityAction,
  editMandateItemAction,
  generatePlanAction,
  proposeTomAction,
  removeActivityAction,
  removeDependencyAction,
  setCompletionAction,
} from "@/modules/planning/actions";
import { Button } from "@/components/ui/button";

/**
 * Buttons and forms for the Integration pages. They only ask: the server re-checks the user's role and every
 * rule (Portfolio Director approval, no dependency loops, valid days) before anything changes.
 */
const input =
  "mt-1 w-full rounded-lg border border-line bg-card px-3 py-2 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-50";
const label = "text-sm font-medium text-ink";

type Option = { key: string; name: string };
type Action = (prev: ActionState, form: FormData) => Promise<ActionState>;

function Feedback({ state }: { state: ActionState }) {
  if (state.error) return <p role="alert" className="mt-2 text-sm text-critical">{state.error}</p>;
  if (state.message) return <p role="status" className="mt-2 text-sm text-good">{state.message}</p>;
  return null;
}

/** Wrap an action so a form closes itself after a successful save. */
function closing(action: Action, close: () => void): Action {
  return async (prev, form) => {
    const result = await action(prev, form);
    if (!result.error) close();
    return result;
  };
}

function WorkstreamSelect({ workstreams, value, name = "workstream" }: { workstreams: Option[]; value?: string; name?: string }) {
  return (
    <label className={label}>
      Workstream
      <select name={name} defaultValue={value ?? ""} required className={input}>
        <option value="" disabled>Choose…</option>
        {workstreams.map((w) => (
          <option key={w.key} value={w.key}>{w.key} {w.name}</option>
        ))}
      </select>
    </label>
  );
}

// --- Plan ---------------------------------------------------------------------------------------------------

export function GenerateButton({ acquisitionId, hasPlan }: { acquisitionId: string; hasPlan: boolean }) {
  const [state, action, pending] = useActionState<ActionState>(generatePlanAction.bind(null, acquisitionId), {});
  return (
    <form action={action}>
      <Button type="submit" disabled={pending}>
        <Wand2 className="size-4" aria-hidden />
        {pending ? "Generating…" : hasPlan ? "Regenerate from approved records" : "Generate plan from approved records"}
      </Button>
      <Feedback state={state} />
    </form>
  );
}

export function CompletionForm({ acquisitionId, value }: { acquisitionId: string; value: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(setCompletionAction.bind(null, acquisitionId), {});
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <label className={label}>
        Expected completion (Day 1)
        <input type="date" name="completion" defaultValue={value} className={input} />
      </label>
      <Button type="submit" variant="secondary" disabled={pending}>{pending ? "Saving…" : "Save date"}</Button>
      <div className="basis-full"><Feedback state={state} /></div>
    </form>
  );
}

export type ActivityFormValues = {
  title: string;
  description: string | null;
  workstream: string;
  startDay: number;
  durationDays: number;
  priority: "CRITICAL" | "HIGH" | "NORMAL";
  ownerRole: string | null;
  successCriteria: string;
  effortDays: number | null;
  costGbp: number | null;
};

function ActivityFields({ v, workstreams }: { v?: ActivityFormValues; workstreams: Option[] }) {
  return (
    <>
      <label className={label}>
        Title
        <input name="title" defaultValue={v?.title} required className={input} />
      </label>
      <div className="grid gap-3 md:grid-cols-4">
        <WorkstreamSelect workstreams={workstreams} value={v?.workstream} />
        <label className={label}>
          Start day (0 = Day 1)
          <input name="startDay" type="number" defaultValue={v?.startDay ?? 1} min={-90} max={365} required className={input} />
        </label>
        <label className={label}>
          Duration (days)
          <input name="durationDays" type="number" defaultValue={v?.durationDays ?? 10} min={1} max={365} required className={input} />
        </label>
        <label className={label}>
          Priority
          <select name="priority" defaultValue={v?.priority ?? "NORMAL"} className={input}>
            <option value="CRITICAL">Critical</option>
            <option value="HIGH">High</option>
            <option value="NORMAL">Normal</option>
          </select>
        </label>
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        <label className={label}>
          Owner (role or name)
          <input name="ownerRole" defaultValue={v?.ownerRole ?? ""} className={input} />
        </label>
        <label className={label}>
          Effort (person-days, optional)
          <input name="effortDays" type="number" min={0} defaultValue={v?.effortDays ?? ""} className={input} />
        </label>
        <label className={label}>
          Cost in £ (optional)
          <input name="costGbp" type="number" min={0} defaultValue={v?.costGbp ?? ""} className={input} />
        </label>
      </div>
      <label className={label}>
        Description
        <textarea name="description" defaultValue={v?.description ?? ""} rows={2} className={input} />
      </label>
      <label className={label}>
        Success criteria
        <input name="successCriteria" defaultValue={v?.successCriteria} required className={input} />
      </label>
    </>
  );
}

export function AddActivity({ acquisitionId, workstreams }: { acquisitionId: string; workstreams: Option[] }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<ActionState, FormData>(closing(addActivityAction.bind(null, acquisitionId), () => setOpen(false)), {});
  if (!open) {
    return (
      <div>
        <Button type="button" variant="secondary" onClick={() => setOpen(true)}>Add an activity</Button>
        <Feedback state={state} />
      </div>
    );
  }
  return (
    <form action={action} className="grid gap-3 rounded-lg bg-surface p-4">
      <ActivityFields workstreams={workstreams} />
      <Feedback state={state} />
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>{pending ? "Adding…" : "Add activity"}</Button>
        <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
    </form>
  );
}

type Other = { id: string; ref: string; title: string };

export function ActivityControls({
  acquisitionId,
  id,
  refName,
  values,
  workstreams,
  others,
  prerequisites,
  canRemove,
}: {
  acquisitionId: string;
  id: string;
  refName: string;
  values: ActivityFormValues;
  workstreams: Option[];
  others: Other[];
  prerequisites: { dependencyId: string; ref: string }[];
  canRemove: boolean;
}) {
  const [mode, setMode] = useState<"idle" | "edit" | "remove">("idle");
  const close = () => setMode("idle");
  const [editState, edit, editing] = useActionState<ActionState, FormData>(closing(editActivityAction.bind(null, acquisitionId, id), close), {});
  const [removeState, remove, removing] = useActionState<ActionState, FormData>(closing(removeActivityAction.bind(null, acquisitionId, id), close), {});
  const [depState, addDep, addingDep] = useActionState<ActionState, FormData>(addDependencyAction.bind(null, acquisitionId, id), {});

  if (mode === "edit") {
    return (
      <form action={edit} className="mt-3 grid gap-3 rounded-lg bg-surface p-4">
        <ActivityFields v={values} workstreams={workstreams} />
        <Feedback state={editState} />
        <div className="flex gap-2">
          <Button type="submit" disabled={editing}>{editing ? "Saving…" : "Save changes"}</Button>
          <Button type="button" variant="secondary" onClick={close}>Cancel</Button>
        </div>
      </form>
    );
  }
  if (mode === "remove") {
    return (
      <form action={remove} className="mt-3 grid gap-3 rounded-lg bg-surface p-4">
        <label className={label}>
          Why remove {refName}? (kept in the audit trail)
          <input name="reason" required className={input} />
        </label>
        <Feedback state={removeState} />
        <div className="flex gap-2">
          <Button type="submit" disabled={removing}>{removing ? "Removing…" : "Remove activity"}</Button>
          <Button type="button" variant="secondary" onClick={close}>Cancel</Button>
        </div>
      </form>
    );
  }
  return (
    <div className="mt-3 grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-ink-muted">Depends on:</span>
        {prerequisites.length === 0 && <span className="text-sm text-ink-muted">nothing</span>}
        {prerequisites.map((p) => (
          <RemoveDependency key={p.dependencyId} acquisitionId={acquisitionId} dependencyId={p.dependencyId} refName={p.ref} />
        ))}
      </div>
      <form action={addDep} className="flex flex-wrap items-end gap-2">
        <label className={label}>
          Add a prerequisite for {refName}
          <select name="prerequisiteId" required defaultValue="" className={input}>
            <option value="" disabled>Choose an activity…</option>
            {others.map((o) => (
              <option key={o.id} value={o.id}>{o.ref} {o.title.slice(0, 70)}</option>
            ))}
          </select>
        </label>
        <Button type="submit" variant="secondary" disabled={addingDep}>{addingDep ? "Adding…" : "Add dependency"}</Button>
      </form>
      <Feedback state={depState} />
      <div className="flex gap-2">
        <Button type="button" variant="secondary" onClick={() => setMode("edit")}>Edit {refName}</Button>
        {canRemove && <Button type="button" variant="secondary" onClick={() => setMode("remove")}>Remove</Button>}
      </div>
      <Feedback state={editState} />
    </div>
  );
}

function RemoveDependency({ acquisitionId, dependencyId, refName }: { acquisitionId: string; dependencyId: string; refName: string }) {
  const [state, action, pending] = useActionState<ActionState>(removeDependencyAction.bind(null, acquisitionId, dependencyId), {});
  return (
    <form action={action} className="inline">
      <button type="submit" disabled={pending} aria-label={`Remove dependency on ${refName}`} className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-ink hover:bg-slate-200">
        {refName} ✕
      </button>
      <Feedback state={state} />
    </form>
  );
}

// --- Mandate ------------------------------------------------------------------------------------------------

export function MandateLibraryPicker({ acquisitionId, items }: { acquisitionId: string; items: { key: string; kind: string; workstreamName: string; text: string }[] }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(addMandateFromLibraryAction.bind(null, acquisitionId), {});
  if (items.length === 0) return <p className="text-sm text-ink-muted">Every starter item is already on the mandate.</p>;
  return (
    <form action={action} className="grid gap-2">
      {items.map((m) => (
        <label key={m.key} className="flex items-start gap-2 text-sm text-ink">
          <input type="checkbox" name="keys" value={m.key} className="mt-1" />
          <span>
            <span className="font-medium">{m.kind === "MANDATORY" ? "Mandatory" : "Expectation"}</span> · {m.workstreamName}: {m.text}
          </span>
        </label>
      ))}
      <div>
        <Button type="submit" disabled={pending}>{pending ? "Adding…" : "Propose ticked items"}</Button>
      </div>
      <Feedback state={state} />
    </form>
  );
}

function MandateFields({ workstreams, v }: { workstreams: Option[]; v?: { kind: string; workstream: string; text: string } }) {
  return (
    <>
      <div className="grid gap-3 md:grid-cols-2">
        <label className={label}>
          Type
          <select name="kind" defaultValue={v?.kind ?? "MANDATORY"} className={input}>
            <option value="MANDATORY">Mandatory (becomes plan activities)</option>
            <option value="EXPECTATION">Expectation (guides the team)</option>
          </select>
        </label>
        <WorkstreamSelect workstreams={workstreams} value={v?.workstream} />
      </div>
      <label className={label}>
        Requirement
        <textarea name="text" defaultValue={v?.text} required rows={2} className={input} />
      </label>
    </>
  );
}

export function AddMandateItem({ acquisitionId, workstreams }: { acquisitionId: string; workstreams: Option[] }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<ActionState, FormData>(closing(addMandateItemAction.bind(null, acquisitionId), () => setOpen(false)), {});
  if (!open) return <Button type="button" variant="secondary" onClick={() => setOpen(true)}>Write your own item</Button>;
  return (
    <form action={action} className="grid gap-3 rounded-lg bg-surface p-4">
      <MandateFields workstreams={workstreams} />
      <Feedback state={state} />
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>{pending ? "Adding…" : "Propose item"}</Button>
        <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
    </form>
  );
}

/** Approve or reject (Portfolio Director), or edit while still proposed (Integration Manager or Portfolio Director). */
export function DecideControls({
  kind,
  acquisitionId,
  id,
  title,
  canDecide,
  canEdit,
  workstreams,
  values,
}: {
  kind: "mandate" | "tom";
  acquisitionId: string;
  id: string;
  title: string;
  canDecide: boolean;
  canEdit: boolean;
  workstreams: Option[];
  values?: { kind: string; workstream: string; text: string };
}) {
  const [mode, setMode] = useState<"idle" | "reject" | "edit">("idle");
  const close = () => setMode("idle");
  const decide = kind === "mandate" ? decideMandateAction : decideTomAction;
  const [approveState, approve, approving] = useActionState<ActionState>(decide.bind(null, acquisitionId, id, "APPROVED"), {});
  const [rejectState, reject, rejecting] = useActionState<ActionState, FormData>(closing(decide.bind(null, acquisitionId, id, "REJECTED"), close), {});
  const [editState, edit, editing] = useActionState<ActionState, FormData>(closing(editMandateItemAction.bind(null, acquisitionId, id), close), {});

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
          <Button type="button" variant="secondary" onClick={close}>Cancel</Button>
        </div>
      </form>
    );
  }
  if (mode === "edit" && values) {
    return (
      <form action={edit} className="mt-3 grid gap-3 rounded-lg bg-surface p-4">
        <MandateFields workstreams={workstreams} v={values} />
        <Feedback state={editState} />
        <div className="flex gap-2">
          <Button type="submit" disabled={editing}>{editing ? "Saving…" : "Save"}</Button>
          <Button type="button" variant="secondary" onClick={close}>Cancel</Button>
        </div>
      </form>
    );
  }
  return (
    <div className="mt-3">
      <div className="flex flex-wrap gap-2">
        {canDecide && (
          <form action={approve}>
            <Button type="submit" disabled={approving} aria-label={`Approve ${title}`}>{approving ? "Approving…" : "Approve"}</Button>
          </form>
        )}
        {canDecide && <Button type="button" variant="secondary" onClick={() => setMode("reject")}>Reject</Button>}
        {canEdit && values && <Button type="button" variant="secondary" onClick={() => setMode("edit")}>Edit</Button>}
      </div>
      {!canDecide && <p className="mt-2 text-sm text-ink-muted">Waiting for a Portfolio Director to approve.</p>}
      <Feedback state={approveState} />
      <Feedback state={editState} />
    </div>
  );
}

// --- Operating model ----------------------------------------------------------------------------------------

export function TomForm({
  acquisitionId,
  workstream,
  name,
  approaches,
  initial,
  hasApproved,
}: {
  acquisitionId: string;
  workstream: string;
  hasApproved?: boolean;
  name: string;
  approaches: { key: string; label: string; description: string }[];
  initial?: { approach: string; decisionRights: string; reportingLine: string; rationale: string };
}) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<ActionState, FormData>(closing(proposeTomAction.bind(null, acquisitionId, workstream), () => setOpen(false)), {});
  if (!open) {
    return (
      <div>
        <Button type="button" variant="secondary" onClick={() => setOpen(true)} aria-label={`Propose operating model for ${name}`}>
          {initial ? "Change proposal" : hasApproved ? "Propose a change" : "Propose"}
        </Button>
        <Feedback state={state} />
      </div>
    );
  }
  return (
    <form action={action} className="mt-3 grid gap-3 rounded-lg bg-surface p-4">
      <fieldset>
        <legend className={label}>Approach for {name}</legend>
        {approaches.map((a) => (
          <label key={a.key} className="mt-1 flex items-start gap-2 text-sm text-ink">
            <input type="radio" name="approach" value={a.key} defaultChecked={initial?.approach === a.key} required className="mt-1" />
            <span><span className="font-medium">{a.label}:</span> {a.description}</span>
          </label>
        ))}
      </fieldset>
      <label className={label}>
        Decision rights
        <input name="decisionRights" defaultValue={initial?.decisionRights} required className={input} />
      </label>
      <label className={label}>
        Reporting line
        <input name="reportingLine" defaultValue={initial?.reportingLine} required className={input} />
      </label>
      <label className={label}>
        Rationale
        <textarea name="rationale" defaultValue={initial?.rationale} required rows={2} className={input} />
      </label>
      <Feedback state={state} />
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Propose"}</Button>
        <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
    </form>
  );
}
