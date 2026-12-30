"use client";

import { startTransition, useActionState, useEffect, useRef, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { ActionState } from "@/modules/assessment/actions";

/** Pieces every form on the People page shares. */
export const input = "mt-1 w-full rounded-lg border border-line bg-card px-3 py-2 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-50";
export const label = "text-sm font-medium text-ink";
export const panel = "mt-3 grid gap-3 rounded-lg bg-surface p-4";
type Action = (prev: ActionState, form: FormData) => Promise<ActionState>;

export function Feedback({ state }: { state: ActionState }) {
  if (state.error) return <p role="alert" className="text-sm text-critical">{state.error}</p>;
  if (state.message) return <p role="status" className="text-sm text-good">{state.message}</p>;
  return null;
}

/** A form that keeps what was typed when the server refuses it (React would clear it). `onDone` runs after a success. */
export function KeepForm({ action, name, submit, busy, onDone, onCancel, children }: { action: Action; name: string; submit: string; busy: string; onDone?: () => void; onCancel?: () => void; children: ReactNode }) {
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
