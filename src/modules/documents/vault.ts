import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

/**
 * Encryption for stored documents (decision D-33). AES-256-GCM, built into Node: it hides the contents and also
 * detects any change, so an altered file refuses to open instead of giving wrong text.
 * The key is one random 32-byte value in a file outside the project and outside OneDrive. If the key and every copy
 * of it are lost, the documents can't be recovered by anyone.
 */
const MAGIC = Buffer.from("A2IKENC1"); // marks an A2IK encrypted file, version 1
const KEY_ID_BYTES = 8; // a fingerprint of the key, to tell "wrong key" from "damaged file"
const IV_BYTES = 12;
const TAG_BYTES = 16;
const HEADER = MAGIC.length + KEY_ID_BYTES;

/** A problem with the key or a stored file, in words a person can act on. */
export class VaultError extends Error {}

export function keyFile(): string {
  return process.env.A2IK_KEY_FILE?.trim() || path.join(/*turbopackIgnore: true*/ os.homedir(), ".a2ik", "document-key.txt");
}

const keyIdOf = (key: Buffer) => createHash("sha256").update("a2ik-key-id").update(key).digest().subarray(0, KEY_ID_BYTES);

/** Read the key. It is 64 hexadecimal characters, so it can be copied into a password manager. */
export async function readKey(): Promise<Buffer> {
  const file = keyFile();
  let text: string;
  try {
    text = (await readFile(/*turbopackIgnore: true*/ file, "utf8")).trim();
  } catch {
    throw new VaultError(`The document key is missing (${file}). Put your copy of the key back in that file. Without it, stored documents can't be opened.`);
  }
  if (!/^[0-9a-f]{64}$/i.test(text)) throw new VaultError(`The document key file (${file}) is damaged. Replace its contents with your copy of the key.`);
  return Buffer.from(text, "hex");
}

/**
 * Create the key on first use. Never replaces an existing file, and refuses if encrypted documents already exist:
 * a new key could not open them, so the right step is to put the old key back.
 */
export async function ensureKey(encryptedFilesExist: boolean): Promise<{ created: boolean }> {
  const file = keyFile();
  if (existsSync(/*turbopackIgnore: true*/ file)) {
    await readKey();
    return { created: false };
  }
  if (encryptedFilesExist) await readKey(); // throws the "missing key" message
  await mkdir(/*turbopackIgnore: true*/ path.dirname(file), { recursive: true });
  try {
    await writeFile(/*turbopackIgnore: true*/ file, randomBytes(32).toString("hex") + "\n", { flag: "wx", mode: 0o600 });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e; // another process has just created it
    return { created: false };
  }
  return { created: true };
}

/** `name` is the stored file's name. It is sealed into the file, so two encrypted files can't be swapped unnoticed. */
export function encrypt(data: Uint8Array, key: Buffer, name: string): Buffer {
  const iv = randomBytes(IV_BYTES);
  const header = Buffer.concat([MAGIC, keyIdOf(key)]);
  const cipher = createCipheriv("aes-256-gcm", key, iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(Buffer.concat([header, Buffer.from(name)]));
  const body = Buffer.concat([cipher.update(data), cipher.final()]);
  return Buffer.concat([header, iv, cipher.getAuthTag(), body]);
}

export function decrypt(file: Buffer, key: Buffer, name: string): Buffer {
  const start = HEADER + IV_BYTES + TAG_BYTES;
  if (file.length < start || !file.subarray(0, MAGIC.length).equals(MAGIC)) throw new VaultError("This stored document is damaged and can't be opened.");
  if (!file.subarray(MAGIC.length, HEADER).equals(keyIdOf(key))) {
    throw new VaultError("This document was locked with a different key. Put the key that was in use when it was uploaded back in place.");
  }
  const decipher = createDecipheriv("aes-256-gcm", key, file.subarray(HEADER, HEADER + IV_BYTES), { authTagLength: TAG_BYTES });
  decipher.setAAD(Buffer.concat([file.subarray(0, HEADER), Buffer.from(name)]));
  decipher.setAuthTag(file.subarray(HEADER + IV_BYTES, start));
  try {
    return Buffer.concat([decipher.update(file.subarray(start)), decipher.final()]);
  } catch {
    throw new VaultError("This stored document has been altered since it was uploaded, so A2IK won't open it.");
  }
}
