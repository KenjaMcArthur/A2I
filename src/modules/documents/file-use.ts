import { db } from "@/lib/db";
import { deleteStoredFile } from "./storage";

/**
 * Identical files share one stored copy, so a copy is removed only when no document and no deck template uses it.
 * Every table that points at stored files must be listed here and in the backup's file list (backup.ts).
 */
export async function deleteFileIfUnused(storagePath: string): Promise<void> {
  const uses = (await db.documentVersion.count({ where: { storagePath } })) + (await db.deckTemplate.count({ where: { storagePath } }));
  if (uses === 0) await deleteStoredFile(storagePath);
}
