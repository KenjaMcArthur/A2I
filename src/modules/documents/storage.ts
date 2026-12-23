import { createHash } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Local file storage (outside the web folder, so files are never served directly).
 * Files are named by their SHA-256 fingerprint: identical files get identical names,
 * which is how duplicate uploads are detected.
 */
// The ignore comments tell the build not to bundle the whole project for these runtime-only paths.
const STORAGE_DIR = process.env.A2IK_STORAGE_DIR || path.join(/*turbopackIgnore: true*/ process.cwd(), "storage");

export function sha256(data: Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

/**
 * A fingerprint of a document's text (not its file bytes). Recorded AI answers are matched with it,
 * so re-saving a file with a new timestamp doesn't break the match, but changing any word does.
 */
export function textFingerprint(chunkTexts: string[]): string {
  return createHash("sha256").update(chunkTexts.join("\n\f\n")).digest("hex");
}

export async function storeFile(data: Uint8Array, extension: string) {
  const hash = sha256(data);
  await mkdir(STORAGE_DIR, { recursive: true });
  const fileName = `${hash}.${extension}`;
  await writeFile(path.join(/*turbopackIgnore: true*/ STORAGE_DIR, fileName), data);
  return { sha256: hash, storagePath: fileName };
}

export async function readStoredFile(storagePath: string): Promise<Buffer> {
  // storagePath is always a bare file name we generated; refuse anything else.
  if (!/^[a-f0-9]{64}\.[a-z]+$/.test(storagePath)) throw new Error("Invalid storage path");
  return readFile(path.join(/*turbopackIgnore: true*/ STORAGE_DIR, storagePath));
}

/** Remove a stored file (used when its acquisition is deleted and no other document still uses it). */
export async function deleteStoredFile(storagePath: string): Promise<void> {
  if (!/^[a-f0-9]{64}\.[a-z]+$/.test(storagePath)) throw new Error("Invalid storage path");
  await rm(path.join(/*turbopackIgnore: true*/ STORAGE_DIR, storagePath), { force: true });
}
