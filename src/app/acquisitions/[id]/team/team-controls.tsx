"use client";

import { useActionState } from "react";
import type { AcquisitionRole } from "@/generated/prisma/enums";
import type { ActionState } from "@/modules/assessment/actions";
import { addMemberAction, changeRoleAction, releaseAccessAction, removeMemberAction } from "@/modules/team/actions";
import { Button } from "@/components/ui/button";

const input = "rounded-lg border border-line bg-card px-3 py-2 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-50";
type Role = { key: AcquisitionRole; label: string };

function Feedback({ state }: { state: ActionState }) {
  if (state.error) return <p role="alert" className="text-sm text-critical">{state.error}</p>;
  if (state.message) return <p role="status" className="text-sm text-good">{state.message}</p>;
  return null;
}

/** Add someone from the organisation with a role. */
export function AddMemberForm({ acquisitionId, people, roles }: { acquisitionId: string; people: { id: string; name: string; email: string }[]; roles: Role[] }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(addMemberAction.bind(null, acquisitionId), {});
  return (
    <form action={action} className="flex flex-col gap-2">
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm font-medium text-ink">
          Person
          <select name="userId" required defaultValue="" aria-label="Person" className={`mt-1 block ${input}`}>
            <option value="" disabled>Choose…</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>{p.name} ({p.email})</option>
            ))}
          </select>
        </label>
        <label className="text-sm font-medium text-ink">
          Role
          <select name="role" required defaultValue="" aria-label="Role" className={`mt-1 block ${input}`}>
            <option value="" disabled>Choose…</option>
            {roles.map((r) => (
              <option key={r.key} value={r.key}>{r.label}</option>
            ))}
          </select>
        </label>
        <Button type="submit" disabled={pending}>{pending ? "Adding…" : "Add to team"}</Button>
      </div>
      <Feedback state={state} />
    </form>
  );
}

/** Change a member's role, remove them, or release access that waits for a person (FR-27). */
export function MemberControls({
  acquisitionId,
  userId,
  name,
  role,
  roles,
  awaitingRelease,
  canRelease,
}: {
  acquisitionId: string;
  userId: string;
  name: string;
  role: AcquisitionRole;
  roles: Role[];
  awaitingRelease: boolean;
  canRelease: boolean;
}) {
  const [roleState, roleAction, rolePending] = useActionState<ActionState, FormData>(changeRoleAction.bind(null, acquisitionId, userId), {});
  const [removeState, removeAction, removePending] = useActionState<ActionState>(removeMemberAction.bind(null, acquisitionId, userId), {});
  const [releaseState, releaseAction, releasePending] = useActionState<ActionState>(releaseAccessAction.bind(null, acquisitionId, userId), {});
  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex flex-wrap items-center justify-end gap-2">
        {awaitingRelease && canRelease && (
          <form action={releaseAction}>
            <Button type="submit" disabled={releasePending} aria-label={`Release access for ${name}`}>
              {releasePending ? "Releasing…" : "Release access"}
            </Button>
          </form>
        )}
        <form action={roleAction} className="flex items-center gap-2">
          <select name="role" defaultValue={role} aria-label={`Role for ${name}`} className={input}>
            {roles.map((r) => (
              <option key={r.key} value={r.key}>{r.label}</option>
            ))}
          </select>
          <Button type="submit" variant="secondary" disabled={rolePending} aria-label={`Save role for ${name}`}>
            {rolePending ? "Saving…" : "Save role"}
          </Button>
        </form>
        <form action={removeAction}>
          <Button type="submit" variant="secondary" disabled={removePending} aria-label={`Remove ${name}`}>
            {removePending ? "Removing…" : "Remove"}
          </Button>
        </form>
      </div>
      <Feedback state={releaseState.error || releaseState.message ? releaseState : roleState.error || roleState.message ? roleState : removeState} />
    </div>
  );
}
