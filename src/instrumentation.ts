/**
 * Next.js calls this once when the A2IK server starts. It makes sure the document key exists and encrypts any
 * file stored before encryption was added. A problem is printed but doesn't stop A2IK: Settings shows it too.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { encryptExistingFiles } = await import("@/modules/documents/storage");
  const { keyFile } = await import("@/modules/documents/vault");
  try {
    const { converted, skipped, keyCreated } = await encryptExistingFiles();
    if (keyCreated) console.log(`A2IK created your document key: ${keyFile()}\nCopy it into a password manager. If it is lost, stored documents can't be opened.`);
    if (converted) console.log(`A2IK encrypted ${converted} stored ${converted === 1 ? "document" : "documents"}.`);
    if (skipped.length) console.warn(`A2IK left ${skipped.length} stored file(s) as they were, because the contents no longer match the original upload.`);
  } catch (e) {
    console.error(`A2IK couldn't check the document store: ${e instanceof Error ? e.message : "unknown error"}`);
  }
}
