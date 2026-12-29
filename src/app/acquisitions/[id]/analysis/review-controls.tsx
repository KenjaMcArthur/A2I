"use client";

import { useActionState, useState } from "react";
import { Sparkles } from "lucide-react";
import {
  acceptAnswerAction,
  answerQuestionAction,
  approveMaturityAction,
  approveRecordAction,
  approveRiskAction,
  assignQuestionAction,
  notApplicableAction,
  proposeAllAction,
  rejectRecordAction,
  startDueDiligenceAction,
  type ActionState,
} from "@/modules/assessment/actions";
import type { RecordKind } from "@/modules/assessment/review";
import { Button } from "@/components/ui/button";

/**
 * Buttons and small forms for the Business Analysis pages. They only ask: the server re-checks the
 * user's role and every rule (verified quotes, 1-5 ratings, reasons) before anything changes.
 */
const input =
  "mt-1 w-full rounded-lg border border-line bg-card px-3 py-2 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-50";
const label = "text-sm font-medium text-ink";

function Feedback({ state }: { state: ActionState }) {
  if (state.error) return <p role="alert" className="mt-2 text-sm text-critical">{state.error}</p>;
  if (state.message) return <p role="status" className="mt-2 text-sm text-good">{state.message}</p>;
  return null;
}

export function ProposeButton({ acquisitionId }: { acquisitionId: string }) {
  const [state, action, pending] = useActionState<ActionState>(proposeAllAction.bind(null, acquisitionId), {});
  return (
    <form action={action}>
      <Button type="submit" disabled={pending}>
        <Sparkles className="size-4" aria-hidden />
        {pending ? "Proposing…" : "Propose from documents"}
      </Button>
      <Feedback state={state} />
    </form>
  );
}

export function StartDdButton({ acquisitionId }: { acquisitionId: string }) {
  const [state, action, pending] = useActionState<ActionState>(startDueDiligenceAction.bind(null, acquisitionId), {});
  return (
    <form action={action}>
      <Button type="submit" disabled={pending}>{pending ? "Adding…" : "Start due diligence questionnaires"}</Button>
      <Feedback state={state} />
    </form>
  );
}

/** For deals started before the library grew. Says what will be added, because new critical questions block plan approval. */
export function AddMissingDdButton({ acquisitionId, total, critical }: { acquisitionId: string; total: number; critical: number }) {
  const [state, action, pending] = useActionState<ActionState>(startDueDiligenceAction.bind(null, acquisitionId), {});
  return (
    <form action={action}>
      <p className="text-sm text-ink-muted">
        The library has {total} question{total === 1 ? "" : "s"} this deal doesn&apos;t have, {critical} of them critical. Adding them keeps every existing answer,
        but lowers the completeness figure, and open critical questions stop the plan being approved.
      </p>
      <Button type="submit" variant="secondary" className="mt-3" disabled={pending}>{pending ? "Adding…" : "Add missing questions"}</Button>
      <Feedback state={state} />
    </form>
  );
}

function RejectForm({ acquisitionId, kind, id, onCancel }: { acquisitionId: string; kind: RecordKind; id: string; onCancel: () => void }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(rejectRecordAction.bind(null, acquisitionId, kind, id), {});
  return (
    <form action={action} className="mt-3 grid gap-3 rounded-lg bg-surface p-4">
      <label className={label}>
        Why reject it? (kept in the audit trail)
        <input name="reason" required className={input} />
      </label>
      <Feedback state={state} />
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>{pending ? "Rejecting…" : "Reject"}</Button>
        <Button type="button" variant="secondary" onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}

/** Approve or reject a thesis item or finding. */
export function ApproveReject({ acquisitionId, kind, id, verified, title }: { acquisitionId: string; kind: "thesis" | "finding"; id: string; verified: boolean; title: string }) {
  const [rejecting, setRejecting] = useState(false);
  const [state, approve, pending] = useActionState<ActionState>(approveRecordAction.bind(null, acquisitionId, kind, id), {});
  if (rejecting) return <RejectForm acquisitionId={acquisitionId} kind={kind} id={id} onCancel={() => setRejecting(false)} />;
  return (
    <div className="mt-3">
      <div className="flex gap-2">
        <form action={approve}>
          <Button type="submit" disabled={pending || !verified} aria-label={`Approve ${title}`} title={verified ? undefined : "A quote wasn't found in its source"}>
            {pending ? "Approving…" : "Approve"}
          </Button>
        </form>
        <Button type="button" variant="secondary" onClick={() => setRejecting(true)}>Reject</Button>
      </div>
      <Feedback state={state} />
    </div>
  );
}

const SCALE = [1, 2, 3, 4, 5];
const IMPACTS = [
  ["financial", "Financial"],
  ["operational", "Operational"],
  ["legal", "Legal and regulatory"],
  ["technology", "Technology"],
  ["reputation", "Reputation"],
  ["people", "People"],
  ["strategic", "Strategic"],
] as const;

function ScaleSelect({ name, value, allowNone, title }: { name: string; value: number | null; allowNone?: boolean; title: string }) {
  return (
    <label className={label}>
      {title}
      <select name={name} defaultValue={value ?? ""} className={input}>
        {allowNone && <option value="">Not relevant</option>}
        {SCALE.map((n) => (
          <option key={n} value={n}>{n}</option>
        ))}
      </select>
    </label>
  );
}

type RiskInitial = { likelihood: number; urgency: number; impacts: Record<string, number | null>; mitigation: string };

/** Approve a risk as proposed, or with the reviewer's own ratings (re-scored by code). */
export function RiskReview({ acquisitionId, id, verified, title, initial }: { acquisitionId: string; id: string; verified: boolean; title: string; initial: RiskInitial }) {
  const [mode, setMode] = useState<"idle" | "edit" | "reject">("idle");
  const [state, action, pending] = useActionState<ActionState, FormData>(approveRiskAction.bind(null, acquisitionId, id), {});
  if (mode === "reject") return <RejectForm acquisitionId={acquisitionId} kind="risk" id={id} onCancel={() => setMode("idle")} />;
  if (mode === "edit") {
    return (
      <form action={action} className="mt-3 grid gap-3 rounded-lg bg-surface p-4" aria-label={`Edit ratings for ${title}`}>
        <input type="hidden" name="mode" value="edit" />
        <div className="grid gap-3 md:grid-cols-2">
          <ScaleSelect name="likelihood" value={initial.likelihood} title="Likelihood (1 to 5)" />
          <ScaleSelect name="urgency" value={initial.urgency} title="Urgency (1 to 5)" />
        </div>
        <div className="grid gap-3 md:grid-cols-4">
          {IMPACTS.map(([key, name]) => (
            <ScaleSelect key={key} name={`impact_${key}`} value={initial.impacts[key] ?? null} allowNone title={name} />
          ))}
        </div>
        <label className={label}>
          Mitigation
          <textarea name="mitigation" defaultValue={initial.mitigation} required rows={2} className={input} />
        </label>
        <label className={label}>
          Reason for the change (kept in the audit trail)
          <input name="reason" required className={input} />
        </label>
        <Feedback state={state} />
        <div className="flex gap-2">
          <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save and approve"}</Button>
          <Button type="button" variant="secondary" onClick={() => setMode("idle")}>Cancel</Button>
        </div>
      </form>
    );
  }
  return (
    <div className="mt-3">
      <div className="flex flex-wrap gap-2">
        <form action={action}>
          <Button type="submit" disabled={pending || !verified} aria-label={`Approve ${title}`}>{pending ? "Approving…" : "Approve"}</Button>
        </form>
        <Button type="button" variant="secondary" disabled={!verified} onClick={() => setMode("edit")}>Change ratings and approve</Button>
        <Button type="button" variant="secondary" onClick={() => setMode("reject")}>Reject</Button>
      </div>
      <Feedback state={state} />
    </div>
  );
}

/** Approve a maturity rating: the reviewer confirms the current level and sets the target. */
export function MaturityReview({ acquisitionId, id, verified, name, currentLevel }: { acquisitionId: string; id: string; verified: boolean; name: string; currentLevel: number | null }) {
  const [rejecting, setRejecting] = useState(false);
  const [state, action, pending] = useActionState<ActionState, FormData>(approveMaturityAction.bind(null, acquisitionId, id), {});
  if (rejecting) return <RejectForm acquisitionId={acquisitionId} kind="maturity" id={id} onCancel={() => setRejecting(false)} />;
  return (
    <form action={action} className="mt-3 grid gap-3 rounded-lg bg-surface p-4" aria-label={`Review maturity for ${name}`}>
      <div className="grid gap-3 md:grid-cols-2">
        <label className={label}>
          Current level
          <select name="currentLevel" defaultValue={currentLevel ?? ""} className={input}>
            <option value="">Unknown</option>
            {SCALE.map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
        </label>
        <ScaleSelect name="targetLevel" value={null} title="Target level (set by you)" />
      </div>
      <label className={label}>
        Why is this target right for this company?
        <input name="targetReason" required className={input} />
      </label>
      <Feedback state={state} />
      <div className="flex gap-2">
        <Button type="submit" disabled={pending || !verified}>{pending ? "Saving…" : "Approve rating and target"}</Button>
        <Button type="button" variant="secondary" onClick={() => setRejecting(true)}>Reject</Button>
      </div>
    </form>
  );
}

type FactOption = { id: string; label: string };
type Member = { id: string; name: string };

/** Work one DD question: answer it (citing approved facts), accept it, mark it not applicable, or assign it. */
export function DdQuestionControls({
  acquisitionId,
  id,
  status,
  canAnswer,
  canAccept,
  facts,
  members,
  initial,
}: {
  acquisitionId: string;
  id: string;
  status: string;
  canAnswer: boolean;
  canAccept: boolean;
  facts: FactOption[];
  members: Member[];
  initial: { answer: string; factIds: string[]; ownerId: string; dueDate: string };
}) {
  const [mode, setMode] = useState<"idle" | "answer" | "na" | "assign">("idle");
  // After a successful save, close the form so the updated question shows.
  const closeOnSuccess =
    (action: (prev: ActionState, form: FormData) => Promise<ActionState>) =>
    async (prev: ActionState, form: FormData): Promise<ActionState> => {
      const result = await action(prev, form);
      if (!result.error) setMode("idle");
      return result;
    };
  const [answerState, answer, answering] = useActionState<ActionState, FormData>(closeOnSuccess(answerQuestionAction.bind(null, acquisitionId, id)), {});
  const [acceptState, accept, accepting] = useActionState<ActionState>(acceptAnswerAction.bind(null, acquisitionId, id), {});
  const [naState, na, marking] = useActionState<ActionState, FormData>(closeOnSuccess(notApplicableAction.bind(null, acquisitionId, id)), {});
  const [assignState, assign, assigning] = useActionState<ActionState, FormData>(closeOnSuccess(assignQuestionAction.bind(null, acquisitionId, id)), {});
  const done = status === "ACCEPTED" || status === "NOT_APPLICABLE";
  if (done) return null;

  if (mode === "answer") {
    return (
      <form action={answer} className="mt-3 grid gap-3 rounded-lg bg-surface p-4">
        <label className={label}>
          Answer
          <textarea name="answer" defaultValue={initial.answer} required rows={3} className={input} />
        </label>
        <fieldset>
          <legend className={label}>Supporting approved facts (each has a verified quote)</legend>
          {facts.length === 0 ? (
            <p className="mt-1 text-sm text-ink-muted">No approved facts yet.</p>
          ) : (
            <div className="mt-1 grid max-h-48 gap-1 overflow-y-auto">
              {facts.map((f) => (
                <label key={f.id} className="flex items-start gap-2 text-sm text-ink-muted">
                  <input type="checkbox" name="factIds" value={f.id} defaultChecked={initial.factIds.includes(f.id)} className="mt-1" />
                  {f.label}
                </label>
              ))}
            </div>
          )}
        </fieldset>
        <Feedback state={answerState} />
        <div className="flex gap-2">
          <Button type="submit" disabled={answering}>{answering ? "Saving…" : "Save answer"}</Button>
          <Button type="button" variant="secondary" onClick={() => setMode("idle")}>Cancel</Button>
        </div>
      </form>
    );
  }
  if (mode === "na") {
    return (
      <form action={na} className="mt-3 grid gap-3 rounded-lg bg-surface p-4">
        <label className={label}>
          Why doesn&apos;t this question apply?
          <input name="reason" required className={input} />
        </label>
        <Feedback state={naState} />
        <div className="flex gap-2">
          <Button type="submit" disabled={marking}>{marking ? "Saving…" : "Mark not applicable"}</Button>
          <Button type="button" variant="secondary" onClick={() => setMode("idle")}>Cancel</Button>
        </div>
      </form>
    );
  }
  if (mode === "assign") {
    return (
      <form action={assign} className="mt-3 grid gap-3 rounded-lg bg-surface p-4 md:grid-cols-2">
        <label className={label}>
          Owner
          <select name="ownerId" defaultValue={initial.ownerId} className={input}>
            <option value="">Nobody yet</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>{m.name}</option>
            ))}
          </select>
        </label>
        <label className={label}>
          Due date
          <input type="date" name="dueDate" defaultValue={initial.dueDate} className={input} />
        </label>
        <div className="md:col-span-2">
          <Feedback state={assignState} />
          <div className="flex gap-2">
            <Button type="submit" disabled={assigning}>{assigning ? "Saving…" : "Save"}</Button>
            <Button type="button" variant="secondary" onClick={() => setMode("idle")}>Cancel</Button>
          </div>
        </div>
      </form>
    );
  }
  return (
    <div className="mt-3">
      <div className="flex flex-wrap gap-2">
        {canAnswer && (
          <Button type="button" variant={status === "OPEN" ? "primary" : "secondary"} onClick={() => setMode("answer")}>
            {status === "OPEN" ? "Answer" : "Edit answer"}
          </Button>
        )}
        {canAccept && status === "ANSWERED" && (
          <form action={accept}>
            <Button type="submit" disabled={accepting}>{accepting ? "Accepting…" : "Accept answer"}</Button>
          </form>
        )}
        {canAccept && (
          <>
            <Button type="button" variant="secondary" onClick={() => setMode("assign")}>Assign</Button>
            <Button type="button" variant="secondary" onClick={() => setMode("na")}>Not applicable</Button>
          </>
        )}
      </div>
      <Feedback state={acceptState} />
    </div>
  );
}
