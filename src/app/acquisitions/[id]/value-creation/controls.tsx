"use client";

import { startTransition, useActionState, useState, type FormEvent } from "react";
import type { ActionState } from "@/modules/assessment/actions";
import {
  addRoadmapDependencyAction,
  approveEnvelopeAction,
  createOpportunityAction,
  removeRoadmapDependencyAction,
  roadmapTimingAction,
  decideOpportunityAction,
  overlapDecisionAction,
  rankOverrideAction,
  setContingencyAction,
  updateOpportunityAction,
} from "@/modules/growth/actions";
import { Button } from "@/components/ui/button";

/**
 * Forms for the Value Creation page. They only ask: the server re-checks the user's role and every rule
 * (Portfolio Director approval, scenarios in order, quotes found in the document) before anything changes.
 */
const input =
  "mt-1 w-full rounded-lg border border-line bg-card px-3 py-2 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-50";
const label = "text-sm font-medium text-ink";

type Action = (prev: ActionState, form: FormData) => Promise<ActionState>;

function Feedback({ state }: { state: ActionState }) {
  if (state.error) return <p role="alert" className="mt-2 text-sm text-critical">{state.error}</p>;
  if (state.message) return <p role="status" className="mt-2 text-sm text-good">{state.message}</p>;
  return null;
}

/**
 * Submit without React's automatic form reset, so a long form keeps what the person typed when the server
 * refuses it (for example, a quote that isn't in the document). Forms that succeed close anyway.
 */
function keepValues(dispatch: (form: FormData) => void) {
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    // Include the button that was pressed (for example "Use default"), as a normal form submission would.
    const submitter = (e.nativeEvent as SubmitEvent).submitter;
    const form = new FormData(e.currentTarget, submitter);
    startTransition(() => dispatch(form));
  };
}

function closing(action: Action, close: () => void): Action {
  return async (prev, form) => {
    const result = await action(prev, form);
    if (!result.error) close();
    return result;
  };
}

export type TypeOption = { key: string; title: string; benefitType: "REVENUE" | "COST_SAVING"; workstream: string; description: string; measure: string };
export type LinkOption = { value: string; label: string };
export type CaseValues = { oneOffCost: number; implementationMonths: number; recurringCostPerYear: number; annualBenefit: number; benefitStartMonth: number; rampMonths: number; basis: string; assumptions: string };
export type OpportunityValues = {
  typeKey: string;
  title: string;
  description: string;
  workstream: string;
  benefitType: "REVENUE" | "COST_SAVING";
  benefitTarget: string;
  successMeasure: string;
  link: string;
  valueScore: number;
  effortScore: number;
  speedScore: number;
  riskScore: number;
  alignmentScore: number;
  cases: Record<"DOWNSIDE" | "BASE" | "UPSIDE", CaseValues>;
};

type FormProps = {
  acquisitionId: string;
  types: TypeOption[];
  workstreams: { key: string; name: string }[];
  links: LinkOption[];
  documents: { versionId: string; title: string }[];
};

const SCORES = [
  { name: "valueScore", label: "Value (5 = largest benefit)" },
  { name: "effortScore", label: "Effort (5 = hardest)" },
  { name: "speedScore", label: "Speed to benefit (5 = fastest)" },
  { name: "riskScore", label: "Delivery risk (5 = riskiest)" },
  { name: "alignmentScore", label: "Thesis alignment (5 = strongest)" },
] as const;

const CASE_FIELDS = [
  { name: "oneOffCost", label: "One-off cost (£)" },
  { name: "implementationMonths", label: "Spent over (months)" },
  { name: "recurringCostPerYear", label: "Recurring cost (£ a year)" },
  { name: "annualBenefit", label: "Annual benefit (£ at full run-rate)" },
  { name: "benefitStartMonth", label: "Benefit starts (month)" },
  { name: "rampMonths", label: "Months to full run-rate" },
] as const;

const SCENARIO_ROWS = [
  { key: "DOWNSIDE", label: "Downside" },
  { key: "BASE", label: "Base" },
  { key: "UPSIDE", label: "Upside" },
] as const;

function OpportunityFields({ types, workstreams, links, documents, values }: Omit<FormProps, "acquisitionId"> & { values?: OpportunityValues }) {
  const [typeKey, setTypeKey] = useState(values?.typeKey ?? "");
  const type = types.find((t) => t.key === typeKey);
  return (
    <>
      <div className="grid gap-3 md:grid-cols-2">
        <label className={label}>
          Initiative type
          <select name="typeKey" required value={typeKey} onChange={(e) => setTypeKey(e.target.value)} className={input}>
            <option value="" disabled>Choose…</option>
            {types.map((t) => (
              <option key={t.key} value={t.key}>{t.title}</option>
            ))}
          </select>
        </label>
        <label className={label}>
          Linked to (approved thesis item or finding)
          <select name="link" required defaultValue={values?.link ?? ""} className={input}>
            <option value="" disabled>Choose…</option>
            {links.map((l) => (
              <option key={l.value} value={l.value}>{l.label}</option>
            ))}
          </select>
        </label>
      </div>
      {type && <p className="text-sm text-ink-muted">{type.description}</p>}
      <label className={label}>
        Title
        <input name="title" required defaultValue={values?.title} className={input} />
      </label>
      <label className={label}>
        Description
        <textarea name="description" required rows={2} defaultValue={values?.description} className={input} />
      </label>
      <div className="grid gap-3 md:grid-cols-3">
        <label className={label}>
          Workstream
          <select key={`ws-${typeKey}`} name="workstream" required defaultValue={values?.workstream ?? type?.workstream ?? ""} className={input}>
            <option value="" disabled>Choose…</option>
            {workstreams.map((w) => (
              <option key={w.key} value={w.key}>{w.key} {w.name}</option>
            ))}
          </select>
        </label>
        <label className={label}>
          Benefit type
          <select key={`bt-${typeKey}`} name="benefitType" required defaultValue={values?.benefitType ?? type?.benefitType ?? ""} className={input}>
            <option value="" disabled>Choose…</option>
            <option value="REVENUE">Revenue (converted to EBITDA at the approved gross margin)</option>
            <option value="COST_SAVING">Cost saving</option>
          </select>
        </label>
        <label className={label}>
          Benefit comes from (customer group or cost line)
          <input name="benefitTarget" required defaultValue={values?.benefitTarget} className={input} />
        </label>
      </div>
      <label className={label}>
        Success measure
        <input key={`sm-${typeKey}`} name="successMeasure" required defaultValue={values?.successMeasure ?? type?.measure ?? ""} className={input} />
      </label>
      <fieldset className="grid gap-3 md:grid-cols-5">
        <legend className="mb-1 text-sm font-semibold text-ink">Prioritisation (1 to 5)</legend>
        {SCORES.map((s) => (
          <label key={s.name} className={label}>
            {s.label}
            <select name={s.name} required defaultValue={values ? String(values[s.name]) : "3"} className={input}>
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </label>
        ))}
      </fieldset>
      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-ink">Business case: three scenarios (estimates in whole pounds; month 1 is the first month after completion)</legend>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[56rem] text-sm">
            <thead>
              <tr className="text-left">
                <th className="py-1 pr-2 font-semibold text-ink">Scenario</th>
                {CASE_FIELDS.map((f) => (
                  <th key={f.name} className="px-1 py-1 font-medium text-ink-muted">{f.label}</th>
                ))}
                <th className="px-1 py-1 font-medium text-ink-muted">Basis</th>
              </tr>
            </thead>
            <tbody>
              {SCENARIO_ROWS.map((s) => {
                const p = s.key.toLowerCase();
                const v = values?.cases[s.key];
                return (
                  <tr key={s.key} className="align-top">
                    <th scope="row" className="py-1 pr-2 text-left font-medium text-ink">{s.label}</th>
                    {CASE_FIELDS.map((f) => (
                      <td key={f.name} className="px-1 py-1">
                        <input
                          name={`${p}.${f.name}`}
                          aria-label={`${s.label} ${f.label}`}
                          inputMode="numeric"
                          required
                          defaultValue={v ? String(v[f.name]) : f.name === "implementationMonths" || f.name === "benefitStartMonth" ? "1" : f.name === "rampMonths" ? "0" : ""}
                          className={input}
                        />
                      </td>
                    ))}
                    <td className="px-1 py-1">
                      <select name={`${p}.basis`} aria-label={`${s.label} basis`} defaultValue={v?.basis ?? "MANAGEMENT_ESTIMATE"} className={input}>
                        <option value="MANAGEMENT_ESTIMATE">Management estimate</option>
                        <option value="ASSUMPTION">Assumption</option>
                        <option value="ILLUSTRATIVE">Illustrative</option>
                      </select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="mt-2 grid gap-3 md:grid-cols-3">
          {SCENARIO_ROWS.map((s) => (
            <label key={s.key} className={label}>
              {s.label} assumptions
              <textarea name={`${s.key.toLowerCase()}.assumptions`} required rows={2} defaultValue={values?.cases[s.key].assumptions} className={input} />
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="grid gap-3 md:grid-cols-[1fr_2fr]">
        <legend className="mb-1 text-sm font-semibold text-ink">Source (optional): an exact quote, checked by code</legend>
        <label className={label}>
          Document
          <select name="sourceVersionId" defaultValue="" className={input}>
            <option value="">None</option>
            {documents.map((d) => (
              <option key={d.versionId} value={d.versionId}>{d.title}</option>
            ))}
          </select>
        </label>
        <label className={label}>
          Quote
          <input name="sourceQuote" className={input} />
        </label>
      </fieldset>
    </>
  );
}

export function AddOpportunity(props: FormProps) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<ActionState, FormData>(closing(createOpportunityAction.bind(null, props.acquisitionId), () => setOpen(false)), {});
  if (!open) {
    return (
      <div>
        <Button type="button" onClick={() => setOpen(true)}>Add an opportunity</Button>
        <Feedback state={state} />
      </div>
    );
  }
  return (
    <form onSubmit={keepValues(action)} className="grid gap-4 rounded-lg bg-surface p-4">
      <OpportunityFields {...props} />
      <Feedback state={state} />
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Propose opportunity"}</Button>
        <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
    </form>
  );
}

export function EditOpportunity(props: FormProps & { id: string; refLabel: string; values: OpportunityValues; approved: boolean }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<ActionState, FormData>(closing(updateOpportunityAction.bind(null, props.acquisitionId, props.id), () => setOpen(false)), {});
  if (!open) {
    return (
      <div>
        <Button type="button" variant="secondary" onClick={() => setOpen(true)} aria-label={`Edit ${props.refLabel}`}>Edit</Button>
        <Feedback state={state} />
      </div>
    );
  }
  return (
    <form onSubmit={keepValues(action)} className="mt-3 grid gap-4 rounded-lg bg-surface p-4">
      {props.approved && <p className="text-sm text-warning">Saving a change sends this opportunity back to the Portfolio Director for approval.</p>}
      <OpportunityFields {...props} values={props.values} />
      <Feedback state={state} />
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save changes"}</Button>
        <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
    </form>
  );
}

export function DecideOpportunity({ acquisitionId, id, refLabel }: { acquisitionId: string; id: string; refLabel: string }) {
  const [rejecting, setRejecting] = useState(false);
  const [approveState, approve, approving] = useActionState<ActionState>(decideOpportunityAction.bind(null, acquisitionId, id, "APPROVED"), {});
  const [rejectState, reject, rejectPending] = useActionState<ActionState, FormData>(decideOpportunityAction.bind(null, acquisitionId, id, "REJECTED"), {});
  if (rejecting) {
    return (
      <form action={reject} className="mt-3 grid gap-3 rounded-lg bg-surface p-4">
        <label className={label}>
          Why reject it? (kept in the audit trail)
          <input name="note" required className={input} />
        </label>
        <Feedback state={rejectState} />
        <div className="flex gap-2">
          <Button type="submit" disabled={rejectPending}>Reject</Button>
          <Button type="button" variant="secondary" onClick={() => setRejecting(false)}>Cancel</Button>
        </div>
      </form>
    );
  }
  return (
    <div className="mt-3">
      <div className="flex gap-2">
        <form action={approve}>
          <Button type="submit" disabled={approving} aria-label={`Approve ${refLabel}`}>Approve</Button>
        </form>
        <Button type="button" variant="secondary" onClick={() => setRejecting(true)} aria-label={`Reject ${refLabel}`}>Reject</Button>
      </div>
      <Feedback state={approveState} />
    </div>
  );
}

export function OverlapDecision({ acquisitionId, id, refLabel, counted, note }: { acquisitionId: string; id: string; refLabel: string; counted: boolean; note: string | null }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(overlapDecisionAction.bind(null, acquisitionId, id), {});
  return (
    <form action={action} className="grid gap-2 md:grid-cols-[auto_1fr_auto] md:items-end" aria-label={`Overlap decision for ${refLabel}`}>
      <label className={label}>
        {refLabel}
        <select name="count" defaultValue={note ? (counted ? "yes" : "no") : "no"} className={input}>
          <option value="no">Leave its benefit out of the totals</option>
          <option value="yes">Keep it: the benefit is separate</option>
        </select>
      </label>
      <label className={label}>
        Why? (kept in the audit trail)
        <input name="note" required defaultValue={note ?? ""} className={input} />
      </label>
      <Button type="submit" variant="secondary" disabled={pending}>Save</Button>
      <div className="md:col-span-3"><Feedback state={state} /></div>
    </form>
  );
}

export function RankOverride({ acquisitionId, id, refLabel, current }: { acquisitionId: string; id: string; refLabel: string; current: number | null }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<ActionState, FormData>(closing(rankOverrideAction.bind(null, acquisitionId, id), () => setOpen(false)), {});
  if (!open) {
    return (
      <>
        <button type="button" onClick={() => setOpen(true)} className="text-sm font-medium text-teal-800 hover:underline" aria-label={`Change rank of ${refLabel}`}>
          {current ? "Change pin" : "Pin rank"}
        </button>
        <Feedback state={state} />
      </>
    );
  }
  return (
    <form action={action} className="mt-2 grid gap-2">
      <label className={label}>
        Rank (empty to unpin)
        <input name="rank" type="number" min={1} defaultValue={current ?? ""} className={input} />
      </label>
      <label className={label}>
        Why?
        <input name="reason" className={input} />
      </label>
      <Feedback state={state} />
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>Save</Button>
        <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
    </form>
  );
}

export function ContingencyForm({ acquisitionId, value }: { acquisitionId: string; value: number }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(setContingencyAction.bind(null, acquisitionId), {});
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <label className={label}>
        Contingency on one-off costs (%)
        <input name="contingencyPct" type="number" min={0} max={50} defaultValue={value} className={input} />
      </label>
      <Button type="submit" variant="secondary" disabled={pending}>Save contingency</Button>
      <div className="basis-full"><Feedback state={state} /></div>
    </form>
  );
}

export function ApproveEnvelope({ acquisitionId, ready }: { acquisitionId: string; ready: boolean }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(approveEnvelopeAction.bind(null, acquisitionId), {});
  return (
    <form action={action} className="grid gap-3">
      <label className={label}>
        Note (optional)
        <input name="note" className={input} />
      </label>
      <div>
        <Button type="submit" disabled={pending || !ready} title={ready ? undefined : "Resolve the items listed first"}>
          {pending ? "Approving…" : "Approve the investment envelope"}
        </Button>
      </div>
      <Feedback state={state} />
    </form>
  );
}

/** First and last day on the roadmap, as Day 1 to Day 180. */
export function RoadmapTiming({ acquisitionId, id, refLabel, fromDay, toDay, timingSet }: { acquisitionId: string; id: string; refLabel: string; fromDay: number; toDay: number; timingSet: boolean }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(roadmapTimingAction.bind(null, acquisitionId, id), {});
  return (
    <form onSubmit={keepValues(action)} className="flex flex-wrap items-end gap-2" aria-label={`Roadmap timing for ${refLabel}`}>
      <label className={label}>
        First day
        <input name="fromDay" type="number" min={1} max={180} defaultValue={fromDay} className={`${input} w-24`} />
      </label>
      <label className={label}>
        Last day
        <input name="toDay" type="number" min={1} max={180} defaultValue={toDay} className={`${input} w-24`} />
      </label>
      <Button type="submit" variant="secondary" disabled={pending}>Save timing</Button>
      {timingSet && (
        <Button type="submit" name="reset" value="yes" variant="secondary" disabled={pending} formNoValidate>
          Use default
        </Button>
      )}
      <div className="basis-full"><Feedback state={state} /></div>
    </form>
  );
}

export function RoadmapDependencies({
  acquisitionId,
  id,
  refLabel,
  needs,
  options,
}: {
  acquisitionId: string;
  id: string;
  refLabel: string;
  needs: { id: string; label: string; conflict: boolean }[];
  options: LinkOption[];
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(addRoadmapDependencyAction.bind(null, acquisitionId, id), {});
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-ink-muted">Can&apos;t start until these finish:</span>
        {needs.length === 0 && <span className="text-ink-muted">nothing</span>}
        {needs.map((n) => (
          <RemoveRoadmapDependency key={n.id} acquisitionId={acquisitionId} dependencyId={n.id} label={n.label} conflict={n.conflict} />
        ))}
      </div>
      <form action={action} className="flex flex-wrap items-end gap-2">
        <label className={label}>
          Add a prerequisite for {refLabel}
          <select name="prerequisite" required defaultValue="" className={input}>
            <option value="" disabled>Choose…</option>
            {options.map((o) => (
              <option key={o.value} value={o.value}>{o.label.slice(0, 90)}</option>
            ))}
          </select>
        </label>
        <Button type="submit" variant="secondary" disabled={pending}>Add</Button>
      </form>
      <Feedback state={state} />
    </div>
  );
}

function RemoveRoadmapDependency({ acquisitionId, dependencyId, label: text, conflict }: { acquisitionId: string; dependencyId: string; label: string; conflict: boolean }) {
  const [state, action, pending] = useActionState<ActionState>(removeRoadmapDependencyAction.bind(null, acquisitionId, dependencyId), {});
  return (
    <form action={action} className="inline">
      <button
        type="submit"
        disabled={pending}
        aria-label={`Remove dependency on ${text}`}
        title={conflict ? "Starts before this prerequisite ends" : undefined}
        className={`rounded-full px-2.5 py-0.5 text-xs font-medium text-ink hover:bg-slate-200 ${conflict ? "bg-amber-100 ring-1 ring-warning" : "bg-slate-100"}`}
      >
        {text.slice(0, 60)} ✕
      </button>
      {state.error && <span role="alert" className="ml-2 text-xs text-critical">{state.error}</span>}
    </form>
  );
}
