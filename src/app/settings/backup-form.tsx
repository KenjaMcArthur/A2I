"use client";

import { useActionState } from "react";
import { backupAction, type BackupState } from "@/modules/backup/actions";
import { Button } from "@/components/ui/button";

/** One click makes a backup and tests it. The second button tests the newest one again. */
export function BackupForm({ canTest }: { canTest: boolean }) {
  const [state, action, pending] = useActionState<BackupState, FormData>(backupAction, {});
  return (
    <form action={action} className="mt-4">
      <div className="flex flex-wrap gap-3">
        <Button type="submit" name="intent" value="create" disabled={pending}>{pending ? "Working…" : "Back up now"}</Button>
        {canTest && (
          <Button type="submit" name="intent" value="test" variant="secondary" disabled={pending}>Test the latest backup</Button>
        )}
      </div>
      {state.error && <p role="alert" className="mt-3 text-sm text-critical">{state.error}</p>}
      {state.message && <p role="status" className="mt-3 text-sm text-good">{state.message}</p>}
    </form>
  );
}
