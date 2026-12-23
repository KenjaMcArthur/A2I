"use client";

import { useActionState, useRef } from "react";
import type { ActionState } from "@/modules/assessment/actions";
import { addCommentAction, completeReviewAction, requestReviewAction } from "@/modules/collaboration/actions";
import { Button } from "@/components/ui/button";

const input = "mt-1 w-full rounded-lg border border-line bg-card px-3 py-2 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-50";
type Person = { id: string; name: string };

function Feedback({ state }: { state: ActionState }) {
  if (state.error) return <p role="alert" className="text-sm text-critical">{state.error}</p>;
  if (state.message) return <p role="status" className="text-sm text-good">{state.message}</p>;
  return null;
}

/** Write a comment and choose who to mention; mentioned people get a notification inside A2IK. */
export function CommentForm({ acquisitionId, type, id, people }: { acquisitionId: string; type: string; id: string; people: Person[] }) {
  const form = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState<ActionState, FormData>(async (prev, data) => {
    const result = await addCommentAction(acquisitionId, type, id, prev, data);
    if (!result.error) form.current?.reset();
    return result;
  }, {});
  return (
    <form ref={form} action={action} className="flex flex-col gap-3">
      <label className="text-sm font-medium text-ink">
        Comment
        <textarea name="body" rows={3} maxLength={2000} required className={input} />
      </label>
      {people.length > 0 && (
        <fieldset className="text-sm text-ink">
          <legend className="font-medium">Mention (they get a notification)</legend>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
            {people.map((p) => (
              <label key={p.id} className="flex items-center gap-1.5">
                <input type="checkbox" name="mention" value={p.id} /> @{p.name}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <div>
        <Button type="submit" disabled={pending}>{pending ? "Posting…" : "Post comment"}</Button>
      </div>
      <Feedback state={state} />
    </form>
  );
}

/** Ask a named team member to review this record, optionally by a date. */
export function RequestReviewForm({ acquisitionId, type, id, people }: { acquisitionId: string; type: string; id: string; people: Person[] }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(requestReviewAction.bind(null, acquisitionId, type, id), {});
  return (
    <form action={action} className="grid gap-3 md:grid-cols-[1fr_auto] md:items-end">
      <label className="text-sm font-medium text-ink">
        Ask
        <select name="assigneeId" required defaultValue="" aria-label="Reviewer" className={input}>
          <option value="" disabled>Choose a team member…</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      </label>
      <label className="text-sm font-medium text-ink">
        By (optional)
        <input type="date" name="dueOn" className={input} />
      </label>
      <label className="text-sm font-medium text-ink md:col-span-2">
        What should they check? (optional)
        <input name="note" maxLength={2000} className={input} />
      </label>
      <div>
        <Button type="submit" variant="secondary" disabled={pending}>{pending ? "Asking…" : "Ask for review"}</Button>
      </div>
      <div className="md:col-span-2">
        <Feedback state={state} />
      </div>
    </form>
  );
}

/** The person asked marks the review done, with an optional note for whoever asked. */
export function CompleteReviewForm({ acquisitionId, requestId }: { acquisitionId: string; requestId: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(completeReviewAction.bind(null, acquisitionId, requestId), {});
  return (
    <form action={action} className="mt-2 flex flex-wrap items-end gap-2">
      <label className="text-sm text-ink">
        Note for them (optional)
        <input name="doneNote" maxLength={2000} className={input} />
      </label>
      <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Mark as reviewed"}</Button>
      <Feedback state={state} />
    </form>
  );
}
