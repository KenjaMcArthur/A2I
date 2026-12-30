"use client";

import { useActionState } from "react";
import { setDeletionLockAction, setReviewDateAction, type RetentionState } from "@/modules/acquisitions/actions";
import { Button } from "@/components/ui/button";

const input = "mt-1 block rounded-lg border border-line bg-card px-3 py-2 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-50";

function Feedback({ state }: { state: RetentionState }) {
  if (state.error) return <p role="alert" className="mt-2 text-sm text-critical">{state.error}</p>;
  if (state.message) return <p role="status" className="mt-2 text-sm text-good">{state.message}</p>;
  return null;
}

export function ReviewDateForm({ acquisitionId, reviewOn, due }: { acquisitionId: string; reviewOn: string; due: boolean }) {
  const [state, action, pending] = useActionState<RetentionState, FormData>(setReviewDateAction.bind(null, acquisitionId), {});
  return (
    <form action={action}>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm font-medium text-ink">
          Next review date
          <input key={reviewOn} type="date" name="reviewOn" required defaultValue={due ? "" : reviewOn} className={input} />
        </label>
        <Button type="submit" disabled={pending}>{due ? "Keep this deal until then" : "Save date"}</Button>
      </div>
      <Feedback state={state} />
    </form>
  );
}

export function DeletionLockForm({ acquisitionId, locked }: { acquisitionId: string; locked: boolean }) {
  const [state, action, pending] = useActionState<RetentionState, FormData>(setDeletionLockAction.bind(null, acquisitionId, !locked), {});
  return (
    <form action={action}>
      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-64 flex-1 text-sm font-medium text-ink">
          Reason
          <input name="reason" required maxLength={500} className={`w-full ${input}`} />
        </label>
        <Button type="submit" variant={locked ? "secondary" : "primary"} disabled={pending}>{locked ? "Allow deletion again" : "Block deletion"}</Button>
      </div>
      <Feedback state={state} />
    </form>
  );
}
