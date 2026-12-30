"use client";

import { useActionState } from "react";
import type { ActionState } from "@/modules/assessment/actions";
import { assignOwnerAction, moveCardAction } from "@/modules/board/actions";

const field = "mt-1 block w-full rounded-lg border border-line bg-card px-2 py-1.5 text-sm";
const OPTIONS = {
  activity: [
    { key: "NOT_STARTED", label: "To do" },
    { key: "IN_PROGRESS", label: "In progress" },
    { key: "BLOCKED", label: "In progress, but blocked" },
    { key: "DONE", label: "Done" },
  ],
  readiness: [
    { key: "NOT_STARTED", label: "To do" },
    { key: "IN_PROGRESS", label: "In progress" },
    { key: "BLOCKED", label: "In progress, but blocked" },
    { key: "READY", label: "Done (ready)" },
  ],
};

/** The "Move to" form on a card. The server re-checks the role and the rules before anything changes. */
export function MoveCard({ acquisitionId, title, move }: { acquisitionId: string; title: string; move: { type: "activity" | "readiness"; id: string; current: string } }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(moveCardAction.bind(null, acquisitionId, move.type, move.id), {});
  const options = OPTIONS[move.type];
  return (
    <details className="mt-2">
      <summary className="cursor-pointer text-xs font-medium text-teal-700" aria-label={`Move ${title}`}>
        Move
      </summary>
      <form action={action} className="mt-2 space-y-2">
        <label className="block text-xs font-medium text-ink">
          Move to
          <select name="to" defaultValue={options.some((o) => o.key === move.current) ? move.current : "NOT_STARTED"} className={field}>
            {options.map((o) => (
              <option key={o.key} value={o.key}>{o.label}</option>
            ))}
          </select>
        </label>
        <label className="block text-xs font-medium text-ink">
          Note (needed if blocked)
          <input name="note" maxLength={1000} className={field} />
        </label>
        <button type="submit" disabled={pending} className="rounded-lg border border-line bg-card px-3 py-1.5 text-xs font-semibold text-ink hover:bg-surface disabled:opacity-60">
          {pending ? "Saving…" : "Save"}
        </button>
        {state.error && <p role="alert" className="text-xs text-critical">{state.error}</p>}
      </form>
    </details>
  );
}

/** The "Assign" form on a card: names the team member responsible. */
export function AssignCard({ acquisitionId, title, assign, people }: { acquisitionId: string; title: string; assign: { type: "activity" | "readiness"; id: string; ownerId: string | null }; people: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(assignOwnerAction.bind(null, acquisitionId, assign.type, assign.id), {});
  return (
    <details className="mt-1">
      <summary className="cursor-pointer text-xs font-medium text-teal-700" aria-label={`Assign ${title}`}>
        Assign
      </summary>
      <form action={action} className="mt-2 space-y-2">
        <label className="block text-xs font-medium text-ink">
          Person responsible
          <select name="ownerId" defaultValue={assign.ownerId ?? ""} className={field}>
            <option value="">Nobody</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </label>
        <button type="submit" disabled={pending} className="rounded-lg border border-line bg-card px-3 py-1.5 text-xs font-semibold text-ink hover:bg-surface disabled:opacity-60">
          {pending ? "Saving…" : "Save owner"}
        </button>
        {state.error && <p role="alert" className="text-xs text-critical">{state.error}</p>}
      </form>
    </details>
  );
}
