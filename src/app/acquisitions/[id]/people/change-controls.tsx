"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import type { ActionState } from "@/modules/assessment/actions";
import {
  approveChangeAction,
  checkMessageAction,
  decideMessageAction,
  rateChangeAction,
  recordCheckInAction,
  removeChangeAction,
  removeCheckInAction,
  removeMessageAction,
  saveChangeAction,
  saveMessageAction,
  setCheckInActionAction,
  shareMessageAction,
} from "@/modules/people/change-actions";
import { Feedback, input, KeepForm, label, panel } from "./form-parts";

/** Forms for messages, changes and staff check-ins. The server re-checks the person's role and every rule. */
type Choice = { key: string; name: string };
type MessageValues = { audience: string; title: string; body: string; likelyQuestions: string | null; senderRole: string; day: number };
type ChangeValues = { title: string; teams: string[]; startDay: number; altersMandate: boolean; leadersConcern: string | null };

/** A single button that runs an action and shows what went wrong, if anything. */
function ActionButton({ run, children, name, primary }: { run: () => Promise<ActionState>; children: string; name: string; primary?: boolean }) {
  const [state, act, pending] = useActionState<ActionState, FormData>(run, {});
  return (
    <form action={act}>
      <Button type="submit" variant={primary ? undefined : "secondary"} disabled={pending} aria-label={name}>{children}</Button>
      <Feedback state={state} />
    </form>
  );
}

/** Remove asks once more before it does anything. */
function RemoveButton({ run, name }: { run: () => Promise<ActionState>; name: string }) {
  const [sure, setSure] = useState(false);
  if (!sure) return <Button type="button" variant="secondary" onClick={() => setSure(true)} aria-label={`Remove ${name}`}>Remove</Button>;
  return (
    <div className="flex gap-2">
      <ActionButton run={run} name={`Yes, remove ${name}`}>Yes, remove it</ActionButton>
      <Button type="button" variant="secondary" onClick={() => setSure(false)}>Keep it</Button>
    </div>
  );
}

function MessageFields({ audiences, v }: { audiences: Choice[]; v?: MessageValues }) {
  return (
    <>
      <div className="grid gap-3 md:grid-cols-3">
        <label className={label}>
          Who it is for
          <select name="audience" required defaultValue={v?.audience ?? ""} className={input}>
            <option value="" disabled>Choose…</option>
            {audiences.map((a) => <option key={a.key} value={a.key}>{a.name}</option>)}
          </select>
        </label>
        <label className={label}>Who delivers it (job role)<input name="senderRole" required defaultValue={v?.senderRole} className={input} /></label>
        <label className={label}>Days from completion (0 is Day 1, minus is before)<input name="day" required defaultValue={v?.day} className={input} /></label>
      </div>
      <label className={label}>Title<input name="title" required defaultValue={v?.title} className={input} /></label>
      <label className={label}>Message<textarea name="body" required rows={5} defaultValue={v?.body} className={input} /></label>
      <label className={label}>Likely questions, with answers<textarea name="likelyQuestions" rows={3} defaultValue={v?.likelyQuestions ?? ""} className={input} /></label>
    </>
  );
}

export function AddMessage({ acquisitionId, audiences }: { acquisitionId: string; audiences: Choice[] }) {
  return (
    <KeepForm action={saveMessageAction.bind(null, acquisitionId, null, 0)} name="Draft a message" submit="Save draft" busy="Saving…">
      <MessageFields audiences={audiences} />
    </KeepForm>
  );
}

export function MessageControls({ acquisitionId, m, audiences, can }: {
  acquisitionId: string;
  m: MessageValues & { id: string; version: number; status: "DRAFT" | "CHECKED" | "APPROVED"; shared: boolean };
  audiences: Choice[];
  can: { edit: boolean; check: boolean; approve: boolean; sendBack: boolean; share: boolean };
}) {
  const [mode, setMode] = useState<"idle" | "edit" | "check" | "back">("idle");
  const close = () => setMode("idle");
  const decide = decideMessageAction.bind(null, acquisitionId, m.id, m.version);
  if (mode === "edit") {
    return (
      <KeepForm action={saveMessageAction.bind(null, acquisitionId, m.id, m.version)} name={`Change ${m.title}`} submit="Save draft" busy="Saving…" onDone={close} onCancel={close}>
        {m.status !== "DRAFT" && <p className="text-sm text-warning">Saving takes back the HR check and any approval.</p>}
        <MessageFields audiences={audiences} v={m} />
      </KeepForm>
    );
  }
  if (mode === "check") return <CheckForm acquisitionId={acquisitionId} m={m} onCancel={close} />;
  if (mode === "back") {
    return (
      <KeepForm action={decide} name={`Send back ${m.title}`} submit="Send back" busy="Saving…" onDone={close} onCancel={close}>
        <input type="hidden" name="decision" value="RETURNED" />
        <label className={label}>What needs to change?<input name="note" required className={input} /></label>
      </KeepForm>
    );
  }
  return (
    <div className="mt-3 flex flex-wrap items-start gap-2">
      {can.check && m.status === "DRAFT" && <Button type="button" onClick={() => setMode("check")} aria-label={`HR check for ${m.title}`}>HR check</Button>}
      {can.approve && <DecideButton decide={decide} title={m.title} />}
      {can.sendBack && <Button type="button" variant="secondary" onClick={() => setMode("back")} aria-label={`Send back ${m.title}`}>{m.status === "APPROVED" ? "Take back approval" : "Send back"}</Button>}
      {can.share && m.status === "APPROVED" && (
        <ActionButton run={shareMessageAction.bind(null, acquisitionId, m.id, !m.shared)} name={`${m.shared ? "Stop sharing" : "Share"} ${m.title}`}>
          {m.shared ? "Stop sharing" : "Share with acquired leadership"}
        </ActionButton>
      )}
      {can.edit && <Button type="button" variant="secondary" onClick={() => setMode("edit")} aria-label={`Change ${m.title}`}>Change</Button>}
      {can.edit && <RemoveButton run={removeMessageAction.bind(null, acquisitionId, m.id)} name={m.title} />}
    </div>
  );
}

function DecideButton({ decide, title }: { decide: (prev: ActionState, form: FormData) => Promise<ActionState>; title: string }) {
  const [state, act, pending] = useActionState<ActionState, FormData>(decide, {});
  return (
    <form action={act}>
      <Button type="submit" name="decision" value="APPROVED" disabled={pending} aria-label={`Approve ${title}`}>Approve</Button>
      <Feedback state={state} />
    </form>
  );
}

function CheckForm({ acquisitionId, m, onCancel }: { acquisitionId: string; m: { id: string; version: number; title: string }; onCancel: () => void }) {
  const [state, act, pending] = useActionState<ActionState, FormData>(async (prev, form) => {
    const next = await checkMessageAction(acquisitionId, m.id, m.version, prev, form);
    if (!next.error) onCancel();
    return next;
  }, {});
  return (
    <form action={act} aria-label={`HR check for ${m.title}`} className={panel}>
      <label className={label}>Note (needed to send it back)<input name="note" className={input} /></label>
      <Feedback state={state} />
      <div className="flex gap-2">
        <Button type="submit" name="decision" value="CHECKED" disabled={pending}>Checked, ready for approval</Button>
        <Button type="submit" name="decision" value="RETURNED" variant="secondary" disabled={pending}>Send back</Button>
        <Button type="button" variant="secondary" onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}

function ChangeFields({ teams, v }: { teams: Choice[]; v?: ChangeValues }) {
  return (
    <>
      <div className="grid gap-3 md:grid-cols-2">
        <label className={label}>What changes<input name="title" required defaultValue={v?.title} className={input} /></label>
        <label className={label}>Starts, in days from completion (0 is Day 1)<input name="startDay" required defaultValue={v?.startDay} className={input} /></label>
      </div>
      <fieldset>
        <legend className={label}>Teams it affects</legend>
        <div className="mt-1 grid gap-1 sm:grid-cols-2 md:grid-cols-4">
          {teams.map((t) => <label key={t.key} className="flex items-center gap-2 text-sm text-ink"><input type="checkbox" name="teams" value={t.key} defaultChecked={v?.teams.includes(t.key)} /> {t.name}</label>)}
        </div>
      </fieldset>
      <label className={label}>What the acquired leaders say will be hard<textarea name="leadersConcern" rows={2} defaultValue={v?.leadersConcern ?? ""} className={input} /></label>
      <label className="flex items-center gap-2 text-sm text-ink"><input type="checkbox" name="altersMandate" defaultChecked={v?.altersMandate} /> This alters the integration mandate, so the Portfolio Director must approve it</label>
      <p className="text-sm text-ink-muted">Write about teams, never about a person.</p>
    </>
  );
}

export function AddChange({ acquisitionId, teams }: { acquisitionId: string; teams: Choice[] }) {
  return (
    <KeepForm action={saveChangeAction.bind(null, acquisitionId, null, 0)} name="Add a change" submit="Add change" busy="Saving…">
      <ChangeFields teams={teams} />
    </KeepForm>
  );
}

export function ChangeControls({ acquisitionId, c, teams, can }: {
  acquisitionId: string;
  c: ChangeValues & { id: string; version: number; difficulty: string | null; support: string | null };
  teams: Choice[];
  can: { edit: boolean; rate: boolean; approve: boolean };
}) {
  const [mode, setMode] = useState<"idle" | "edit" | "rate">("idle");
  const close = () => setMode("idle");
  if (mode === "edit") {
    return (
      <KeepForm action={saveChangeAction.bind(null, acquisitionId, c.id, c.version)} name={`Change ${c.title}`} submit="Save" busy="Saving…" onDone={close} onCancel={close}>
        {c.difficulty && <p className="text-sm text-warning">Saving takes back the HR rating and any approval.</p>}
        <ChangeFields teams={teams} v={c} />
      </KeepForm>
    );
  }
  if (mode === "rate") {
    return (
      <KeepForm action={rateChangeAction.bind(null, acquisitionId, c.id, c.version)} name={`Rate ${c.title}`} submit="Save rating" busy="Saving…" onDone={close} onCancel={close}>
        <label className={label}>
          How hard is this for people?
          <select name="difficulty" required defaultValue={c.difficulty ?? ""} className={input}>
            <option value="" disabled>Choose…</option>
            <option value="LOW">Low</option>
            <option value="MEDIUM">Medium</option>
            <option value="HIGH">High</option>
          </select>
        </label>
        <label className={label}>What support they get<textarea name="support" required rows={2} defaultValue={c.support ?? ""} className={input} /></label>
      </KeepForm>
    );
  }
  return (
    <div className="mt-3 flex flex-wrap items-start gap-2">
      {can.rate && <Button type="button" variant={c.difficulty ? "secondary" : undefined} onClick={() => setMode("rate")} aria-label={`Rate ${c.title}`}>{c.difficulty ? "Rate again" : "Rate the effect"}</Button>}
      {can.approve && <ActionButton primary run={approveChangeAction.bind(null, acquisitionId, c.id, c.version)} name={`Approve ${c.title}`}>Approve</ActionButton>}
      {can.edit && <Button type="button" variant="secondary" onClick={() => setMode("edit")} aria-label={`Change ${c.title}`}>Change</Button>}
      {can.edit && <RemoveButton run={removeChangeAction.bind(null, acquisitionId, c.id)} name={c.title} />}
    </div>
  );
}

export function RecordCheckIn({ acquisitionId, day, statements, minimum }: { acquisitionId: string; day: number; statements: { key: string; text: string }[]; minimum: number }) {
  return (
    <KeepForm action={recordCheckInAction.bind(null, acquisitionId, day)} name={`Record the Day ${day} check-in`} submit={`Save Day ${day} totals`} busy="Saving…">
      <label className={label}>How many people answered (at least {minimum})<input name="responses" required inputMode="numeric" className={input} /></label>
      {statements.map((s) => (
        <fieldset key={s.key}>
          <legend className={label}>{s.text}</legend>
          <div className="mt-1 grid gap-3 sm:grid-cols-3">
            {(["agree", "neutral", "disagree"] as const).map((part) => (
              <label key={part} className="text-sm text-ink-muted">
                {part === "agree" ? "Agree" : part === "neutral" ? "Neither" : "Disagree"}
                <input name={`${s.key}-${part}`} required inputMode="numeric" aria-label={`${s.text} ${part}`} className={input} />
              </label>
            ))}
          </div>
        </fieldset>
      ))}
    </KeepForm>
  );
}

export function CheckInControls({ acquisitionId, id, day, action, can }: { acquisitionId: string; id: string; day: number; action: string | null; can: { act: boolean; remove: boolean } }) {
  const [open, setOpen] = useState(false);
  if (open) {
    return (
      <KeepForm action={setCheckInActionAction.bind(null, acquisitionId, id)} name={`What happens after Day ${day}`} submit="Save" busy="Saving…" onDone={() => setOpen(false)} onCancel={() => setOpen(false)}>
        <label className={label}>What will you do about it?<textarea name="action" required rows={2} defaultValue={action ?? ""} className={input} /></label>
      </KeepForm>
    );
  }
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {can.act && <Button type="button" variant="secondary" onClick={() => setOpen(true)}>{action ? "Change what happens next" : "Say what happens next"}</Button>}
      {can.remove && <RemoveButton run={removeCheckInAction.bind(null, acquisitionId, id)} name={`Day ${day} totals`} />}
    </div>
  );
}
