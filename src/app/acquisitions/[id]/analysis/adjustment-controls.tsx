"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { ActionState } from "@/modules/assessment/actions";
import { addAdjustmentAction, approveAdjustmentAction, proposeAdjustmentsAction, rejectAdjustmentAction } from "@/modules/knowledge-base/adjustment-actions";

/** Forms for adjustments and debt-like items. The server re-checks roles, quotes and amounts. */
const input = "mt-1 w-full rounded-lg border border-line bg-card px-3 py-2 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-50";
const label = "text-sm font-medium text-ink";
type Source = { versionId: string; title: string; alreadyRead: boolean };

function Feedback({ state }: { state: ActionState }) {
  if (state.error) return <p role="alert" className="mt-2 text-sm text-critical">{state.error}</p>;
  if (state.message) return <p role="status" className="mt-2 text-sm text-good">{state.message}</p>;
  return null;
}

function DocumentSelect({ documents, showRead }: { documents: Source[]; showRead?: boolean }) {
  return (
    <select name="versionId" required defaultValue="" className={input}>
      <option value="" disabled>Choose a document…</option>
      {documents.map((d) => <option key={d.versionId} value={d.versionId}>{d.title}{showRead && d.alreadyRead ? " (read before)" : ""}</option>)}
    </select>
  );
}

export function AdjustmentSources({ acquisitionId, documents, periods }: { acquisitionId: string; documents: Source[]; periods: string[] }) {
  const [adding, setAdding] = useState(false);
  const [proposeState, propose, proposing] = useActionState<ActionState, FormData>(proposeAdjustmentsAction.bind(null, acquisitionId), {});
  const [addState, add, saving] = useActionState<ActionState, FormData>(addAdjustmentAction.bind(null, acquisitionId), {});
  const [kind, setKind] = useState("ADJUSTMENT");
  const addForm = useRef<HTMLFormElement>(null);
  // Submitted by hand so that a refused form keeps what was typed (React clears a form after its action runs).
  useEffect(() => {
    if (addState.message) addForm.current?.reset();
  }, [addState]);
  if (documents.length === 0) return <p className="text-sm text-ink-muted">Upload the financial due diligence report first.</p>;
  return (
    <>
      <form action={propose} className="flex flex-wrap items-end gap-3">
        <label className={label}>Document to read<DocumentSelect documents={documents} showRead /></label>
        <Button type="submit" disabled={proposing}>{proposing ? "Reading…" : "Propose adjustments"}</Button>
        <Button type="button" variant="secondary" aria-expanded={adding} onClick={() => setAdding(!adding)}>{adding ? "Close" : "Add one by hand"}</Button>
        <div className="basis-full"><Feedback state={proposeState} /></div>
      </form>
      {adding && (
        <form
          ref={addForm}
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            startTransition(() => add(data));
          }}
          aria-label="Add an item by hand" className="mt-3 grid gap-3 rounded-lg bg-surface p-4">
          <div className="grid gap-3 md:grid-cols-2">
            <label className={label}>
              Kind
              <select name="kind" value={kind} onChange={(e) => setKind(e.target.value)} className={input}>
                <option value="ADJUSTMENT">Adjustment to EBITDA</option>
                <option value="DEBT_LIKE">Debt-like item</option>
              </select>
            </label>
            <label className={label}>Year<input name="period" required defaultValue={periods.at(-1) ?? ""} placeholder="FY2026" className={input} /></label>
            <label className={label}>Name<input name="title" required className={input} /></label>
            {kind === "ADJUSTMENT" && <label className={label}>Sellers&rsquo; amount (empty if they made no claim)<input name="sellersAmount" className={input} /></label>}
            <label className={label}>Supported amount<input name="supportedAmount" required className={input} /></label>
          </div>
          <label className={label}>Reason<input name="reason" required className={input} /></label>
          <label className={label}>Document it comes from<DocumentSelect documents={documents} /></label>
          <label className={label}>Exact words from that document, including the amounts<textarea name="quote" required rows={2} className={input} /></label>
          <Feedback state={addState} />
          <div><Button type="submit" disabled={saving}>{saving ? "Checking…" : "Add as a proposal"}</Button></div>
        </form>
      )}
    </>
  );
}

export function AdjustmentReview({ acquisitionId, id, title, status, verified, supportedAmount }: { acquisitionId: string; id: string; title: string; status: "PROPOSED" | "APPROVED"; verified: boolean; supportedAmount: number }) {
  const [mode, setMode] = useState<"idle" | "edit" | "reject">("idle");
  const [state, approve, approving] = useActionState<ActionState, FormData>(approveAdjustmentAction.bind(null, acquisitionId, id), {});
  const [rejectState, reject, rejecting] = useActionState<ActionState, FormData>(rejectAdjustmentAction.bind(null, acquisitionId, id), {});
  const cancel = <Button type="button" variant="secondary" onClick={() => setMode("idle")}>Cancel</Button>;

  if (mode === "reject") {
    return (
      <form action={reject} className="mt-3 grid gap-3 rounded-lg bg-surface p-4">
        <label className={label}>Why reject it? (kept in the audit trail)<input name="reason" required className={input} /></label>
        <Feedback state={rejectState} />
        <div className="flex gap-2"><Button type="submit" disabled={rejecting}>{rejecting ? "Rejecting…" : "Reject"}</Button>{cancel}</div>
      </form>
    );
  }
  if (mode === "edit" && status === "PROPOSED") {
    return (
      <form action={approve} className="mt-3 grid gap-3 rounded-lg bg-surface p-4">
        <input type="hidden" name="mode" value="edit" />
        <label className={label}>Supported amount<input name="supportedAmount" required defaultValue={supportedAmount} className={input} /></label>
        <label className={label}>Why the change? (kept in the audit trail)<input name="note" required className={input} /></label>
        <Feedback state={state} />
        <div className="flex gap-2"><Button type="submit" disabled={approving}>{approving ? "Saving…" : "Save and approve"}</Button>{cancel}</div>
      </form>
    );
  }
  if (status === "APPROVED") {
    return <div className="mt-3"><Button type="button" variant="secondary" onClick={() => setMode("reject")} aria-label={`Take back approval of ${title}`}>Take back approval</Button></div>;
  }
  return (
    <div className="mt-3">
      <div className="flex flex-wrap gap-2">
        <form action={approve}><Button type="submit" disabled={approving || !verified} aria-label={`Approve ${title}`}>{approving ? "Approving…" : "Approve"}</Button></form>
        <Button type="button" variant="secondary" disabled={!verified} onClick={() => setMode("edit")}>Correct the amount</Button>
        <Button type="button" variant="secondary" onClick={() => setMode("reject")}>Reject</Button>
      </div>
      <Feedback state={state} />
    </div>
  );
}
