"use client";

import { useActionState, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

/**
 * "Approve ticked" for routine batch review. The tick boxes sit beside each record on the server-rendered
 * page and join this form through the HTML `form` attribute (a form can't sit inside another form, and
 * each record already has its own approve and reject forms). Nothing is ticked until the reviewer ticks it.
 * The server re-checks every record: role, verified quotes, and anything that needs a judgement on its own.
 */
type State = { error?: string; message?: string };

export function BulkApprove({
  formId,
  noun,
  action,
}: {
  formId: string;
  /** Plural, for the labels: "facts", "risks". */
  noun: string;
  action: (prev: State, form: FormData) => Promise<State>;
}) {
  const [state, submit, pending] = useActionState<State, FormData>(action, {});
  const [ticked, setTicked] = useState(0);
  const [available, setAvailable] = useState(0);

  useEffect(() => {
    const boxes = () => Array.from(document.querySelectorAll<HTMLInputElement>(`input[type="checkbox"][form="${formId}"]`));
    const recount = () => {
      setTicked(boxes().filter((b) => b.checked).length);
      setAvailable(boxes().length);
    };
    recount();
    document.addEventListener("change", recount);
    // The page re-renders after an approval, which removes approved records' boxes.
    const observer = new MutationObserver(recount);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      document.removeEventListener("change", recount);
      observer.disconnect();
    };
  }, [formId]);

  const setAll = (checked: boolean) => {
    document.querySelectorAll<HTMLInputElement>(`input[type="checkbox"][form="${formId}"]`).forEach((b) => (b.checked = checked));
    setTicked(checked ? available : 0);
  };

  if (available === 0 && !state.message && !state.error) return null;
  return (
    <form id={formId} action={submit} className="flex flex-wrap items-center gap-3 rounded-lg bg-surface px-4 py-3" aria-label={`Approve ticked ${noun}`}>
      <span className="text-sm text-ink">
        {ticked} of {available} {noun} ready for approval ticked
      </span>
      <Button type="button" variant="secondary" onClick={() => setAll(ticked < available)}>
        {ticked < available ? "Tick all" : "Untick all"}
      </Button>
      <Button type="submit" disabled={pending || ticked === 0}>
        {pending ? "Approving…" : `Approve ${ticked} ticked`}
      </Button>
      <span className="text-xs text-ink-muted">Each approval is recorded under your name. Conflicting values and unverified quotes need a review on their own.</span>
      {state.error && <p role="alert" className="w-full text-sm text-critical">{state.error}</p>}
      {state.message && <p role="status" className="w-full text-sm text-good">{state.message}</p>}
    </form>
  );
}

/** The tick box for one record. Only shown for records a batch may approve. */
export function BulkTick({ formId, id, label }: { formId: string; id: string; label: string }) {
  return (
    <label className="inline-flex items-center gap-2 text-sm text-ink">
      <input type="checkbox" name="id" value={id} form={formId} className="size-4 accent-teal-700" aria-label={`Tick ${label} for approval`} />
      Tick for approval
    </label>
  );
}
