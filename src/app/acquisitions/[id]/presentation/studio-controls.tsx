"use client";

import { useActionState } from "react";
import type { ActionState } from "@/modules/assessment/actions";
import { approveDeckAction, setIncludedAction, setSlideTitleAction } from "@/modules/presentation/actions";
import { Button } from "@/components/ui/button";

const input = "rounded-lg border border-line bg-card px-3 py-2 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-50";
const small = "rounded-md border border-line bg-card px-2.5 py-1 text-xs font-medium text-ink hover:bg-surface disabled:opacity-50";

function Feedback({ state }: { state: ActionState }) {
  if (state.error) return <p role="alert" className="text-sm text-critical">{state.error}</p>;
  if (state.message) return <p role="status" className="text-sm text-good">{state.message}</p>;
  return null;
}

/** Include or leave out one slide, or every slide of a section. */
export function IncludeButton({ acquisitionId, slides, included, label }: { acquisitionId: string; slides: number[]; included: boolean; label: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(setIncludedAction.bind(null, acquisitionId), {});
  return (
    <form action={action} className="inline-flex items-center gap-2">
      <input type="hidden" name="slides" value={slides.join(",")} />
      <input type="hidden" name="included" value={String(included)} />
      <button type="submit" disabled={pending} className={small}>
        {label}
      </button>
      {state.error && <span role="alert" className="text-xs text-critical">{state.error}</span>}
    </form>
  );
}

/** Reword a slide's title, or go back to the title built from the records. */
export function TitleEditor({ acquisitionId, slideNumber, title, edited }: { acquisitionId: string; slideNumber: number; title: string; edited: boolean }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(setSlideTitleAction.bind(null, acquisitionId, slideNumber), {});
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-xs font-medium text-teal-50/90 hover:text-white">Edit title</summary>
      <form action={action} className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-card p-3 text-ink">
        <input name="title" defaultValue={title} maxLength={160} aria-label={`Title for slide ${slideNumber}`} className={`min-w-80 flex-1 ${input}`} />
        <Button type="submit" disabled={pending}>Save title</Button>
        {edited && (
          <button type="submit" name="intent" value="reset" disabled={pending} className={small}>
            Use the built title
          </button>
        )}
        <div className="w-full">
          <Feedback state={state} />
        </div>
      </form>
    </details>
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
