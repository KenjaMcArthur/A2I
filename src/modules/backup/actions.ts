"use server";

import { refresh } from "next/cache";
import { AccessDeniedError } from "@/security/access";
import { getCurrentUser } from "@/security/session";
import { VaultError } from "@/modules/documents/vault";
import { BackupError } from "./settings";
import { backUpNow, testLatestBackup } from "./service";

export type BackupState = { error?: string; message?: string };

/** "Back up now" and "Test the latest backup" on the Settings page. */
export async function backupAction(_prev: BackupState, form: FormData): Promise<BackupState> {
  const user = await getCurrentUser();
  try {
    const message = form.get("intent") === "test" ? await testLatestBackup(user.id) : await backUpNow(user.id);
    refresh();
    return { message };
  } catch (e) {
    if (e instanceof BackupError || e instanceof VaultError) return { error: e.message };
    if (e instanceof AccessDeniedError) return { error: "Only an Integration Manager or Portfolio Director can make backups." };
    throw e;
  }
}
