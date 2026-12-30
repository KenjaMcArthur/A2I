import { createHash, randomBytes } from "node:crypto";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { decrypt, encrypt, ensureKey, readKey, VaultError } from "./vault";

/**
 * Local file storage (outside the web folder, so files are never served directly).
 * Files are named by their SHA-256 fingerprint: identical files get identical names,
 * which is how duplicate uploads are detected. On disk each one is encrypted (vault.ts) and ends in ".enc".
 */
// The ignore comments tell the build not to bundle the whole project for these runtime-only paths.
export const storageDir = () => process.env.A2IK_STORAGE_DIR || path.join(/*turbopackIgnore: true*/ process.cwd(), "storage");

const PLAIN = /^[a-f0-9]{64}\.[a-z]+$/; // a stored file's name, as kept in the database
const ENCRYPTED = /^[a-f0-9]{64}\.[a-z]+\.enc$/;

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

/** The full path of a stored file. storagePath is always a bare name we generated; anything else is refused. */
function locate(storagePath: string): string {
  if (!PLAIN.test(storagePath)) throw new Error("Invalid storage path");
  return path.join(/*turbopackIgnore: true*/ storageDir(), storagePath);
}

async function names(): Promise<string[]> {
  try {
    return await readdir(/*turbopackIgnore: true*/ storageDir());
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return []; // nothing stored yet
    throw e;
  }
}

async function prepareKey(): Promise<{ key: Buffer; created: boolean }> {
  const { created } = await ensureKey((await names()).some((n) => ENCRYPTED.test(n)));
  return { key: await readKey(), created };
}

/** Write the encrypted file, prove it opens to the same bytes, and only then give it its final name. */
async function writeEncrypted(storagePath: string, data: Uint8Array, key: Buffer) {
  const target = `${locate(storagePath)}.enc`;
  const temporary = `${target}.${randomBytes(4).toString("hex")}.tmp`;
  try {
    await writeFile(/*turbopackIgnore: true*/ temporary, encrypt(data, key, storagePath));
    const back = decrypt(await readFile(/*turbopackIgnore: true*/ temporary), key, storagePath);
    if (!back.equals(data)) throw new VaultError("The encrypted copy of a document didn't match the original. Nothing was changed.");
    await rename(temporary, target);
  } finally {
    await rm(temporary, { force: true });
  }
}

export async function storeFile(data: Uint8Array, extension: string) {
  const hash = sha256(data);
  const storagePath = `${hash}.${extension}`;
  await mkdir(/*turbopackIgnore: true*/ storageDir(), { recursive: true });
  await writeEncrypted(storagePath, data, (await prepareKey()).key);
  return { sha256: hash, storagePath };
}

export async function readStoredFile(storagePath: string): Promise<Buffer> {
  const file = `${locate(storagePath)}.enc`;
  let encrypted: Buffer;
  try {
    encrypted = await readFile(/*turbopackIgnore: true*/ file);
  } catch {
    throw new VaultError("The stored file for this document is missing.");
  }
  return decrypt(encrypted, await readKey(), storagePath);
}

/** Remove a stored file (used when no document uses it any more). */
export async function deleteStoredFile(storagePath: string): Promise<void> {
  const file = locate(storagePath);
  await rm(/*turbopackIgnore: true*/ `${file}.enc`, { force: true });
  await rm(/*turbopackIgnore: true*/ file, { force: true });
}

export type Conversion = { converted: number; skipped: string[]; keyCreated: boolean };

/**
 * Encrypt files stored before encryption existed. Runs each time A2IK starts and normally finds nothing to do.
 * A file is converted only if its contents still match its fingerprint, and the readable copy is deleted only
 * after the encrypted one has been opened and compared.
 */
export async function encryptExistingFiles(): Promise<Conversion> {
  const { key, created } = await prepareKey();
  const skipped: string[] = [];
  let converted = 0;
  for (const name of (await names()).filter((n) => PLAIN.test(n))) {
    const data = await readFile(/*turbopackIgnore: true*/ locate(name));
    if (sha256(data) !== name.split(".")[0]) {
      skipped.push(name);
      continue;
    }
    await writeEncrypted(name, data, key);
    await rm(/*turbopackIgnore: true*/ locate(name));
    converted++;
  }
  return { converted, skipped, keyCreated: created };
}

/** For the Settings page: how many files are stored, and whether any is still readable without the key. */
export async function storageStatus(): Promise<{ encrypted: number; readable: number; problem: string | null }> {
  const all = await names();
  let problem: string | null = null;
  const encrypted = all.filter((n) => ENCRYPTED.test(n)).length;
  try {
    if (encrypted > 0) await readKey();
  } catch (e) {
    if (!(e instanceof VaultError)) throw e;
    problem = e.message;
  }
  return { encrypted, readable: all.filter((n) => PLAIN.test(n)).length, problem };
}
