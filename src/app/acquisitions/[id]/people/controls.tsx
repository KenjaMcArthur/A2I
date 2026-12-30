"use client";

import { startTransition, useActionState, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { ActionState } from "@/modules/assessment/actions";
import {
  addKeyRoleAction,
  assignCheckAction,
  decideRetentionAction,
  proposeKeyRolesAction,
  proposeRetentionAction,
  recordAnswerAction,
  rejectKeyRoleAction,
  reopenCheckAction,
  saveKeyRoleAction,
  startChecksAction,
} from "@/modules/people/actions";

/** Forms for the People page. The server re-checks the person's role and every rule. */
const input = "mt-1 w-full rounded-lg border border-line bg-card px-3 py-2 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-50";
const label = "text-sm font-medium text-ink";
const panel = "mt-3 grid gap-3 rounded-lg bg-surface p-4";
type Source = { versionId: string; title: string; alreadyRead: boolean };
type Workstream = { key: string; name: string };
type Values = {
  title: string;
  workstream: string;
  holderName: string | null;
  vacant: boolean;
  critical: boolean;
  why: string;
  noticeMonths: number | null;
  standIn: string | null;
  leavesAfterMonths: number | null;
  handoverMonths: number | null;
  retention: string;
};
type Action = (prev: ActionState, form: FormData) => Promise<ActionState>;

function Feedback({ state }: { state: ActionState }) {
  if (state.error) return <p role="alert" className="text-sm text-critical">{state.error}</p>;
  if (state.message) return <p role="status" className="text-sm text-good">{state.message}</p>;
  return null;
}

/** A form that keeps what was typed when the server refuses it (React would clear it). `onDone` runs after a success. */
function KeepForm({ action, name, submit, busy, onDone, onCancel, children }: { action: Action; name: string; submit: string; busy: string; onDone?: () => void; onCancel?: () => void; children: ReactNode }) {
  const ref = useRef<HTMLFormElement>(null);
  const [state, run, pending] = useActionState<ActionState, FormData>(async (prev, form) => {
    const next = await action(prev, form);
    if (!next.error) onDone?.();
    return next;
  }, {});
  useEffect(() => {
    if (state.message) ref.current?.reset();
  }, [state]);
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => run(data));
  };
  return (
    <form ref={ref} onSubmit={onSubmit} aria-label={name} className={panel}>
      {children}
      <Feedback state={state} />
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>{pending ? busy : submit}</Button>
        {onCancel && <Button type="button" variant="secondary" onClick={onCancel}>Cancel</Button>}
      </div>
    </form>
  );
}

function DocumentSelect({ documents, showRead }: { documents: Source[]; showRead?: boolean }) {
  return (
    <select name="versionId" required defaultValue="" className={input}>
      <option value="" disabled>Choose a document…</option>
      {documents.map((d) => <option key={d.versionId} value={d.versionId}>{d.title}{showRead && d.alreadyRead ? " (read before)" : ""}</option>)}
    </select>
  );
}

export function ProposeRoles({ acquisitionId, documents }: { acquisitionId: string; documents: Source[] }) {
  const [state, propose, pending] = useActionState<ActionState, FormData>(proposeKeyRolesAction.bind(null, acquisitionId), {});
  if (documents.length === 0) return <p className="text-sm text-ink-muted">There are no documents you can open yet. The Integration Manager can mark a document &ldquo;HR and people&rdquo; on the Documents page.</p>;
  return (
    <form action={propose} className="flex flex-wrap items-end gap-3">
      <label className={label}>Document to read<DocumentSelect documents={documents} showRead /></label>
      <Button type="submit" disabled={pending}>{pending ? "Reading…" : "Propose key roles"}</Button>
      <div className="basis-full"><Feedback state={state} /></div>
    </form>
  );
}

function RoleFields({ workstreams, v }: { workstreams: Workstream[]; v?: Values }) {
  return (
    <>
      <div className="grid gap-3 md:grid-cols-2">
        <label className={label}>Job role<input name="title" required defaultValue={v?.title} className={input} /></label>
        <label className={label}>
          Function
          <select name="workstream" required defaultValue={v?.workstream ?? ""} className={input}>
            <option value="" disabled>Choose…</option>
            {workstreams.map((w) => <option key={w.key} value={w.key}>{w.name}</option>)}
          </select>
        </label>
        <label className={label}>Stand-in, by job role (empty if nobody could cover)<input name="standIn" defaultValue={v?.standIn ?? ""} className={input} /></label>
        <label className={label}>Holder&rsquo;s name (only if the quote contains it)<input name="holderName" defaultValue={v?.holderName ?? ""} className={input} /></label>
        <label className={label}>Notice period, in months<input name="noticeMonths" inputMode="numeric" defaultValue={v?.noticeMonths ?? ""} className={input} /></label>
        <label className={label}>Leaves how many months after completion?<input name="leavesAfterMonths" inputMode="numeric" defaultValue={v?.leavesAfterMonths ?? ""} className={input} /></label>
        <label className={label}>Handover needs, in months<input name="handoverMonths" inputMode="numeric" defaultValue={v?.handoverMonths ?? ""} className={input} /></label>
        <label className={label}>
          Retention agreement
          <select name="retention" defaultValue={v?.retention ?? "UNKNOWN"} className={input}>
            <option value="UNKNOWN">Not known</option>
            <option value="NONE">No agreement</option>
            <option value="AGREED">Agreement in place</option>
          </select>
        </label>
      </div>
      <label className={label}>Why it matters<textarea name="why" required rows={2} defaultValue={v?.why} className={input} /></label>
      <div className="flex flex-wrap gap-6">
        <label className="flex items-center gap-2 text-sm text-ink"><input type="checkbox" name="critical" defaultChecked={v?.critical} /> Critical role</label>
        <label className="flex items-center gap-2 text-sm text-ink"><input type="checkbox" name="vacant" defaultChecked={v?.vacant} /> Vacant now</label>
      </div>
      <p className="text-sm text-ink-muted">Never write about anyone&apos;s pay, health, grievances or performance.</p>
    </>
  );
}

export function AddRole({ acquisitionId, documents, workstreams }: { acquisitionId: string; documents: Source[]; workstreams: Workstream[] }) {
  const [open, setOpen] = useState(false);
  const [source, setSource] = useState("statement");
  return (
    <div className="mt-3">
      <Button type="button" variant="secondary" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Close" : "Add a role yourself"}</Button>
      {open && (
        <KeepForm action={addKeyRoleAction.bind(null, acquisitionId)} name="Add a key role" submit="Add as a proposal" busy="Checking…">
          <RoleFields workstreams={workstreams} />
          <label className={label}>
            Where this comes from
            <select name="source" value={source} onChange={(e) => setSource(e.target.value)} className={input}>
              <option value="statement">Something management said</option>
              <option value="document">A document</option>
            </select>
          </label>
          {source === "document" ? (
            <>
              <label className={label}>Document<DocumentSelect documents={documents} /></label>
              <label className={label}>Exact words from that document<textarea name="quote" required rows={2} className={input} /></label>
            </>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              <label className={label}>Who said it (job role)<input name="statedBy" required className={input} /></label>
              <label className={label}>When<input name="statedOn" type="date" required className={input} /></label>
            </div>
          )}
        </KeepForm>
      )}
    </div>
  );
}

export function RoleControls({ acquisitionId, id, status, verified, values, workstreams }: { acquisitionId: string; id: string; status: "PROPOSED" | "APPROVED"; verified: boolean; values: Values; workstreams: Workstream[] }) {
  const [mode, setMode] = useState<"idle" | "edit" | "reject">("idle");
  const [state, approve, pending] = useActionState<ActionState, FormData>(saveKeyRoleAction.bind(null, acquisitionId, id), {});
  const close = () => setMode("idle");
  const proposed = status === "PROPOSED";
  if (mode === "edit") {
    return (
      <KeepForm action={saveKeyRoleAction.bind(null, acquisitionId, id)} name={`Change ${values.title}`} submit={proposed ? "Save and approve" : "Save"} busy="Saving…" onDone={close} onCancel={close}>
        <input type="hidden" name="mode" value="edit" />
        <RoleFields workstreams={workstreams} v={values} />
        <label className={label}>Why the change? (kept in the audit trail)<input name="reason" className={input} /></label>
      </KeepForm>
    );
  }
  if (mode === "reject") {
    return (
      <KeepForm action={rejectKeyRoleAction.bind(null, acquisitionId, id)} name={`Reject ${values.title}`} submit={proposed ? "Reject" : "Take off the list"} busy="Saving…" onDone={close} onCancel={close}>
        <label className={label}>Why? (kept in the audit trail)<input name="reason" required className={input} /></label>
      </KeepForm>
    );
  }
  return (
    <div className="mt-3 grid gap-2">
      <div className="flex flex-wrap gap-2">
        {proposed && <form action={approve}><Button type="submit" disabled={pending || !verified} aria-label={`Approve ${values.title}`}>{pending ? "Approving…" : "Approve"}</Button></form>}
        <Button type="button" variant="secondary" disabled={!verified} onClick={() => setMode("edit")} aria-label={`Change ${values.title}`}>{proposed ? "Correct and approve" : "Change"}</Button>
        <Button type="button" variant="secondary" onClick={() => setMode("reject")} aria-label={`Reject ${values.title}`}>{proposed ? "Reject" : "Take off the list"}</Button>
      </div>
      <Feedback state={state} />
    </div>
  );
}

export function ProposeOffer({ acquisitionId, roles }: { acquisitionId: string; roles: { id: string; title: string }[] }) {
  return (
    <KeepForm action={proposeRetentionAction.bind(null, acquisitionId)} name="Propose a retention offer" submit="Propose to the Portfolio Director" busy="Saving…">
      <label className={label}>Name of the offer<input name="title" required className={input} /></label>
      <fieldset>
        <legend className={label}>Roles it covers</legend>
        <div className="mt-1 grid gap-1 sm:grid-cols-2">
          {roles.map((r) => <label key={r.id} className="flex items-center gap-2 text-sm text-ink"><input type="checkbox" name="roleIds" value={r.id} /> {r.title}</label>)}
        </div>
      </fieldset>
      <label className={label}>What is offered, without individual amounts<textarea name="terms" required rows={2} className={input} /></label>
      <label className={label}>Total cost for all these roles, in pounds<input name="totalCost" required inputMode="numeric" className={input} /></label>
    </KeepForm>
  );
}

export function OfferDecision({ acquisitionId, id, status }: { acquisitionId: string; id: string; status: "PROPOSED" | "APPROVED" }) {
  const [state, decide, pending] = useActionState<ActionState, FormData>(decideRetentionAction.bind(null, acquisitionId, id), {});
  return (
    <form action={decide} className={panel} aria-label="Decide this offer">
      <label className={label}>Note (needed to reject)<input name="note" className={input} /></label>
      <Feedback state={state} />
      <div className="flex gap-2">
        {status === "PROPOSED" && <Button type="submit" name="decision" value="APPROVED" disabled={pending}>Approve offer</Button>}
        <Button type="submit" name="decision" value="REJECTED" variant="secondary" disabled={pending}>{status === "PROPOSED" ? "Reject offer" : "Take back approval"}</Button>
      </div>
    </form>
  );
}

export function StartChecks({ acquisitionId }: { acquisitionId: string }) {
  const [state, start, pending] = useActionState<ActionState, FormData>(startChecksAction.bind(null, acquisitionId), {});
  return (
    <form action={start} className="mb-3 grid gap-2">
      <div><Button type="submit" disabled={pending}>{pending ? "Starting…" : "Start the employment checks"}</Button></div>
      <Feedback state={state} />
    </form>
  );
}

export function CheckControls({ acquisitionId, id, answered, ownerId, dueDay, people }: { acquisitionId: string; id: string; answered: boolean; ownerId: string | null; dueDay: number; people: { id: string; name: string }[] }) {
  const [mode, setMode] = useState<"idle" | "assign" | "answer" | "reopen">("idle");
  const close = () => setMode("idle");
  if (mode === "assign") {
    return (
      <KeepForm action={assignCheckAction.bind(null, acquisitionId, id)} name="Set owner and deadline" submit="Save" busy="Saving…" onDone={close} onCancel={close}>
        <label className={label}>
          Owner
          <select name="ownerId" defaultValue={ownerId ?? ""} className={input}>
            <option value="">Nobody</option>
            {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <label className={label}>Deadline, in days from completion (minus means before)<input name="dueDay" required defaultValue={dueDay} className={input} /></label>
      </KeepForm>
    );
  }
  if (mode === "answer") {
    return (
      <KeepForm action={recordAnswerAction.bind(null, acquisitionId, id)} name="Record the answer" submit="Record answer" busy="Saving…" onDone={close} onCancel={close}>
        <label className={label}>What the specialist said<textarea name="answer" required rows={3} className={input} /></label>
        <div className="grid gap-3 md:grid-cols-2">
          <label className={label}>Specialist or firm<input name="answeredBy" required className={input} /></label>
          <label className={label}>Date of the answer<input name="answeredOn" type="date" required className={input} /></label>
        </div>
      </KeepForm>
    );
  }
  if (mode === "reopen") {
    return (
      <KeepForm action={reopenCheckAction.bind(null, acquisitionId, id)} name="Reopen this check" submit="Reopen" busy="Saving…" onDone={close} onCancel={close}>
        <label className={label}>Why does it need a new answer? (kept in the audit trail)<input name="reason" required className={input} /></label>
      </KeepForm>
    );
  }
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {answered ? <Button type="button" variant="secondary" onClick={() => setMode("reopen")}>Reopen</Button> : <Button type="button" onClick={() => setMode("answer")}>Record the answer</Button>}
      <Button type="button" variant="secondary" onClick={() => setMode("assign")}>Owner and deadline</Button>
    </div>
  );
}
