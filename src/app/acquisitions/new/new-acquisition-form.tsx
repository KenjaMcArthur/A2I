"use client";

import { useActionState } from "react";
import { createAcquisitionAction, type CreateAcquisitionState } from "@/modules/acquisitions/actions";
import { Button, ButtonLink } from "@/components/ui/button";

const fields = [
  { name: "codeName", label: "Code name", placeholder: "Project Atlas", required: true },
  { name: "targetName", label: "Target company (optional)", placeholder: "Leave blank to keep confidential", required: false },
  { name: "sector", label: "Sector", placeholder: "HR & Payroll Software", required: true },
  { name: "country", label: "Country code", placeholder: "GB", defaultValue: "GB", required: true },
  { name: "currency", label: "Reporting currency", placeholder: "GBP", defaultValue: "GBP", required: true },
] as const;

export function NewAcquisitionForm() {
  const [state, formAction, pending] = useActionState<CreateAcquisitionState, FormData>(createAcquisitionAction, {});
  return (
    <form action={formAction} className="flex flex-col gap-5" noValidate>
      {fields.map((f) => {
        const error = state.errors?.[f.name]?.[0];
        return (
          <div key={f.name}>
            <label htmlFor={f.name} className="block text-sm font-medium text-ink">
              {f.label}
            </label>
            <input
              // React clears a form after each submission; re-mounting with the returned values restores what was typed.
              key={state.values?.[f.name] ?? "initial"}
              id={f.name}
              name={f.name}
              placeholder={f.placeholder}
              defaultValue={state.values?.[f.name] ?? ("defaultValue" in f ? f.defaultValue : undefined)}
              required={f.required}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${f.name}-error` : undefined}
              className="mt-1.5 w-full rounded-lg border border-line bg-card px-3 py-2 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-50 aria-invalid:border-critical"
            />
            {error && (
              <p id={`${f.name}-error`} className="mt-1 text-xs text-critical">
                {error}
              </p>
            )}
          </div>
        );
      })}
      {state.message && <p className="text-sm text-critical">{state.message}</p>}
      <div className="flex gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Creating…" : "Create acquisition"}
        </Button>
        <ButtonLink href="/" variant="secondary">
          Cancel
        </ButtonLink>
      </div>
    </form>
  );
}
