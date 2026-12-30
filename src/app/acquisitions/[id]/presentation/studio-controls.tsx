"use client";

import { useActionState } from "react";
import type { ActionState } from "@/modules/assessment/actions";
import { approveDeckAction, setIncludedAction } from "@/modules/presentation/actions";
import { Button } from "@/components/ui/button";

const input = "rounded-lg border border-line bg-card px-3 py-2 text-sm outline-none focus:border-link focus:ring-2 focus:ring-tint";
const small = "rounded-md border border-line bg-card px-2.5 py-1 text-xs font-medium text-ink hover:bg-surface disabled:opacity-50";

export function Feedback({ state }: { state: ActionState }) {
  if (state.error) return <p role="alert" className="text-sm text-critical">{state.error}</p>;
  if (state.message) return <p role="status" className="text-sm text-good">{state.message}</p>;
  return null;
}

/** Include or leave out one slide, or every slide of a section. */
export function IncludeButton({ acquisitionId, slides, included, label, name }: { acquisitionId: string; slides: number[]; included: boolean; label: string; name: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(setIncludedAction.bind(null, acquisitionId), {});
  return (
    <form action={action} className="inline-flex items-center gap-2">
      <input type="hidden" name="slides" value={slides.join(",")} />
      <input type="hidden" name="included" value={String(included)} />
      <button type="submit" disabled={pending} aria-label={name} className={small}>
        {label}
      </button>
      {state.error && <span role="alert" className="text-xs text-critical">{state.error}</span>}
    </form>
  );
}

/** The Portfolio Director approves the deck as it stands. */
export function ApproveDeckForm({ acquisitionId }: { acquisitionId: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(approveDeckAction.bind(null, acquisitionId), {});
  return (
    <form action={action} className="flex flex-col gap-2">
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm font-medium text-ink">
          Note (optional)
          <input name="note" maxLength={1000} className={`mt-1 block w-80 ${input}`} />
        </label>
        <Button type="submit" disabled={pending}>{pending ? "Approving…" : "Approve this version"}</Button>
      </div>
      <Feedback state={state} />
    </form>
  );
}
