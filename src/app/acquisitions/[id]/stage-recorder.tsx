"use client";

import { useActionState } from "react";
import type { ActionState } from "@/modules/assessment/actions";
import { recordStageAction } from "@/modules/planning/actions";
import { Button } from "@/components/ui/button";

/** Record a deal milestone with the date it happened (FR-23). A2IK records milestones; it doesn't execute them. */
const input =
  "mt-1 w-full rounded-lg border border-line bg-card px-3 py-2 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-50";
const label = "text-sm font-medium text-ink";

export function StageRecorder({ acquisitionId, stages }: { acquisitionId: string; stages: { key: string; label: string }[] }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(recordStageAction.bind(null, acquisitionId), {});
  return (
    <form action={action} className="grid gap-3 md:grid-cols-[1fr_auto_2fr_auto] md:items-end">
      <label className={label}>
        Milestone
        <select name="stage" required defaultValue="" className={input}>
          <option value="" disabled>Choose…</option>
          {stages.map((s) => (
            <option key={s.key} value={s.key}>{s.label}</option>
          ))}
        </select>
      </label>
      <label className={label}>
        Date it happened
        <input type="date" name="occurredOn" required className={input} />
      </label>
      <label className={label}>
        Note (needed for on hold, abandoned or archived)
        <input name="note" className={input} />
      </label>
      <Button type="submit" disabled={pending}>{pending ? "Recording…" : "Record milestone"}</Button>
      {state.error && <p role="alert" className="text-sm text-critical md:col-span-4">{state.error}</p>}
      {state.message && <p role="status" className="text-sm text-good md:col-span-4">{state.message}</p>}
    </form>
  );
}
