"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { checkAssumptionAction, decideDriftAction, linkActivityAction, lockCaseAction, recordReadingAction, saveCaseDraftAction } from "@/modules/investment-case/actions";
import { input, KeepForm, label } from "../people/form-parts";

/** Forms for the investment case. The server re-checks the person's role and every rule. */
type Choice = { key: string; name: string };
export type DraftValues = {
  wording: string | null;
  fieldKey: string | null;
  unit: string | null;
  direction: string | null;
  startValue: number | null;
  targetValue: number | null;
  dueOn: string | null;
  ownerId: string | null;
};

export function EditDraft({ acquisitionId, item, v, fields, people }: { acquisitionId: string; item: { id: string; title: string; original: string; objective: boolean }; v: DraftValues; fields: Choice[]; people: Choice[] }) {
  const [open, setOpen] = useState(false);
  const name = `${item.objective ? "Set target for" : "Set number for"} ${item.title}`;
  if (!open) return <Button type="button" variant="secondary" onClick={() => setOpen(true)} aria-label={name}>{item.objective ? "Set target and owner" : "Set number"}</Button>;
  return (
    <KeepForm action={saveCaseDraftAction.bind(null, acquisitionId, item.id)} name={name} submit="Save" busy="Saving…" onDone={() => setOpen(false)} onCancel={() => setOpen(false)}>
      <label className={label}>Your own wording (leave empty to keep the document&apos;s)<input name="wording" defaultValue={v.wording ?? ""} placeholder={item.original} className={input} /></label>
      <div className="grid gap-3 md:grid-cols-2">
        <label className={label}>
          Figure to compare with
          <select name="fieldKey" defaultValue={v.fieldKey ?? ""} className={input}>
            <option value="">None of these</option>
            {fields.map((f) => <option key={f.key} value={f.key}>{f.name}</option>)}
          </select>
        </label>
        <label className={label}>If none of these, what the number counts<input name="unit" defaultValue={v.unit ?? ""} placeholder="working days" className={input} /></label>
        <label className={label}>
          Minimum or maximum
          <select name="direction" defaultValue={v.direction ?? ""} className={input}>
            <option value="">Choose…</option>
            <option value="AT_LEAST">At least</option>
            <option value="AT_MOST">At most</option>
          </select>
        </label>
        <label className={label}>{item.objective ? "Target" : "Number assumed"}<input name="targetValue" defaultValue={v.targetValue ?? ""} className={input} /></label>
        {item.objective && (
          <>
            <label className={label}>Starting value<input name="startValue" defaultValue={v.startValue ?? ""} className={input} /></label>
            <label className={label}>Target date<input name="dueOn" type="date" defaultValue={v.dueOn ?? ""} className={input} /></label>
            <label className={label}>
              Owner
              <select name="ownerId" defaultValue={v.ownerId ?? ""} className={input}>
                <option value="">Nobody yet</option>
                {people.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}
              </select>
            </label>
          </>
        )}
      </div>
    </KeepForm>
  );
}

export function LockCase({ acquisitionId, hash, next }: { acquisitionId: string; hash: string; next: number }) {
  return (
    <KeepForm action={lockCaseAction.bind(null, acquisitionId, hash)} name={`Lock version ${next}`} submit={`Lock version ${next}`} busy="Locking…">
      {next > 1 && <label className={label}>Why the case is changing<textarea name="reason" required rows={2} className={input} /></label>}
      <p className="text-sm text-ink-muted">A locked version can&apos;t be edited. A later change becomes a new version beside it.</p>
    </KeepForm>
  );
}

export function CheckAssumption({ acquisitionId, item, evidence }: { acquisitionId: string; item: { id: string; title: string; statementKey: string }; evidence: Choice[] }) {
  const [open, setOpen] = useState(false);
  if (!open) return <Button type="button" variant="secondary" onClick={() => setOpen(true)} aria-label={`Check ${item.title}`}>Check</Button>;
  return (
    <KeepForm action={checkAssumptionAction.bind(null, acquisitionId, item.id, item.statementKey)} name={`Check ${item.title}`} submit="Save check" busy="Saving…" onDone={() => setOpen(false)} onCancel={() => setOpen(false)}>
      <label className={label}>
        Does it still hold?
        <select name="status" required defaultValue="" className={input}>
          <option value="" disabled>Choose…</option>
          <option value="HOLDING">Holding</option>
          <option value="IN_DOUBT">In doubt</option>
          <option value="BROKEN">Broken</option>
        </select>
      </label>
      <fieldset>
        <legend className={label}>Approved records that show this</legend>
        {evidence.length === 0 ? (
          <p className="mt-1 text-sm text-ink-muted">None yet. Approve a finding, obligation, risk or fact first.</p>
        ) : (
          <div className="mt-1 grid max-h-60 gap-1 overflow-auto rounded-lg border border-line bg-card p-3">
            {evidence.map((e) => <label key={e.key} className="flex items-start gap-2 text-sm text-ink"><input type="checkbox" name="evidence" value={e.key} className="mt-1" />{e.name}</label>)}
          </div>
        )}
      </fieldset>
      <label className={label}>Note (optional)<textarea name="note" rows={2} className={input} /></label>
    </KeepForm>
  );
}

export function DecideDrift({ acquisitionId, drift, choices }: { acquisitionId: string; drift: { key: string; title: string; decided: boolean }; choices: Choice[] }) {
  const [open, setOpen] = useState(false);
  if (!open) return <Button type="button" variant={drift.decided ? "secondary" : "primary"} onClick={() => setOpen(true)} aria-label={`Decide on ${drift.title}`}>{drift.decided ? "Decide again" : "Decide"}</Button>;
  return (
    <KeepForm action={decideDriftAction.bind(null, acquisitionId, drift.key)} name={`Decide on ${drift.title}`} submit="Record decision" busy="Saving…" onDone={() => setOpen(false)} onCancel={() => setOpen(false)}>
      <label className={label}>
        What to do
        <select name="choice" required defaultValue="" className={input}>
          <option value="" disabled>Choose…</option>
          {choices.map((c) => <option key={c.key} value={c.key}>{c.name}</option>)}
        </select>
      </label>
      <label className={label}>Reason<textarea name="reason" required rows={2} className={input} /></label>
      {choices.some((c) => c.key === "CHANGE_CASE") && <p className="text-sm text-ink-muted">If you change the case, update its wording or number below and lock a new version. This point stays open until then.</p>}
    </KeepForm>
  );
}

export function LinkActivity({ acquisitionId, activity, options }: { acquisitionId: string; activity: { id: string; title: string }; options: Choice[] }) {
  const [open, setOpen] = useState(false);
  if (!open) return <Button type="button" variant="secondary" onClick={() => setOpen(true)} aria-label={`Link ${activity.title}`}>Say what it serves</Button>;
  return (
    <KeepForm action={linkActivityAction.bind(null, acquisitionId, activity.id)} name={`Link ${activity.title}`} submit="Save link" busy="Saving…" onCancel={() => setOpen(false)}>
      <label className={label}>
        This activity serves
        <select name="serves" required defaultValue="" className={input}>
          <option value="" disabled>Choose…</option>
          {options.map((o) => <option key={o.key} value={o.key}>{o.name}</option>)}
        </select>
      </label>
    </KeepForm>
  );
}

export function EnterFigure({ acquisitionId, target, reviews }: { acquisitionId: string; target: { id: string; title: string; measure: string; unit: string | null }; reviews: Choice[] }) {
  const [open, setOpen] = useState(false);
  const name = `Enter figure for ${target.title}`;
  if (!open) return <div className="mt-2"><Button type="button" variant="secondary" onClick={() => setOpen(true)} aria-label={name}>Enter figure</Button></div>;
  const unit = target.unit === "GBP" ? "£" : target.unit;
  return (
    <KeepForm action={recordReadingAction.bind(null, acquisitionId, target.id, target.measure)} name={name} submit="Save figure" busy="Saving…" onDone={() => setOpen(false)} onCancel={() => setOpen(false)}>
      <div className="grid gap-3 md:grid-cols-3">
        <label className={label}>
          Review
          <select name="day" defaultValue={reviews.at(-1)?.key} className={input}>
            {reviews.map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}
          </select>
        </label>
        <label className={label}>{unit ? `Figure (${unit})` : "Figure"}<input name="value" className={input} /></label>
        <label className={label}>Figure is from<input name="asOf" type="date" className={input} /></label>
      </div>
      <label className={label}>Where it comes from<input name="source" placeholder="Management accounts, March 2027" className={input} /></label>
      <label className={label}>Note (optional)<input name="note" className={input} /></label>
      <p className="text-sm text-ink-muted">To correct a figure, enter it again for the same review. The first entry stays in the history.</p>
    </KeepForm>
  );
}
