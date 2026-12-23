import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { checkCredentials, endSession, hashToken, MAX_FAILED_SIGN_INS, SignInError, startSession, userForToken } from "@/security/auth";
import { createAcquisition } from "@/modules/acquisitions/service";
import { MAX_UPLOAD_BYTES, uploadDocument, UploadRejectedError } from "@/modules/documents/service";
import { hashPassword } from "@/security/password";
import { resetDatabase } from "../support/fixtures";

const PASSWORD = "correct horse battery";

/**
 * Security pack (milestone 8): sign-in and upload checks that protect every acquisition. Sessions are stored only
 * as hashes, repeated wrong passwords lock the account, and uploads must be real, non-empty files of an allowed
 * type and size.
 */
let users: Awaited<ReturnType<typeof resetDatabase>>;
let acquisitionId: string;

beforeAll(async () => {
  users = await resetDatabase();
  acquisitionId = (await createAcquisition(users.im.id, { codeName: "Project Atlas", sector: "HR & Payroll Software", country: "GB", currency: "GBP" })).id;
  for (const u of [users.pd, users.lead]) await db.user.update({ where: { id: u.id }, data: { passwordHash: await hashPassword(PASSWORD) } });
});

afterAll(async () => {
  await db.$disconnect();
});

describe("sessions and sign-in (security pack)", () => {
  it("stores only a hash of the session token, so a copy of the database can't be used to sign in", async () => {
    const { token } = await startSession(users.im.id);
    const stored = await db.session.findMany({ where: { userId: users.im.id } });
    expect(stored.some((s) => s.tokenHash === hashToken(token))).toBe(true);
    expect(stored.some((s) => s.tokenHash === token)).toBe(false);
    expect(await userForToken(stored[0].tokenHash)).toBeNull();
    expect((await userForToken(token))?.id).toBe(users.im.id);
    await endSession(token);
    expect(await userForToken(token)).toBeNull();
  });

  it("locks the account after repeated wrong passwords, even for the right password", async () => {
    for (let i = 0; i < MAX_FAILED_SIGN_INS; i++) await expect(checkCredentials(users.pd.email, "wrong-password")).rejects.toThrow(SignInError);
    await expect(checkCredentials(users.pd.email, PASSWORD)).rejects.toThrow(/Too many failed attempts/);
  });

  it("gives the same answer for an unknown email as for a wrong password", async () => {
    const unknown = await checkCredentials("nobody@northbridge.example", "x").catch((e: Error) => e.message);
    const wrong = await checkCredentials(users.lead.email, "x").catch((e: Error) => e.message);
    expect(unknown).toBe(wrong);
  });
});

describe("upload checks (security pack)", () => {
  const upload = (fileName: string, data: Uint8Array) => uploadDocument(users.im.id, acquisitionId, { title: "Test file", fileName, data });

  it.each([
    ["an empty file", "empty.pdf", new Uint8Array(0), /empty/],
    ["a file over the size limit", "big.pdf", new Uint8Array(MAX_UPLOAD_BYTES + 1), /20 MB/],
    ["a program renamed as a PDF", "invoice.pdf", new TextEncoder().encode("MZ this is not a PDF"), /Only PDF|could not be read/],
    ["a type that isn't allowed", "macro.xlsm", new TextEncoder().encode("PK fake"), /Only PDF/],
    ["a damaged Word file", "broken.docx", new Uint8Array([80, 75, 3, 4, 1, 2, 3]), /could not be read|Only PDF/],
  ])("refuses %s", async (_name, fileName, data, message) => {
    await expect(upload(fileName, data)).rejects.toThrow(UploadRejectedError);
    await expect(upload(fileName, data)).rejects.toThrow(message);
  });

  it("stored nothing for the refused files", async () => {
    expect(await db.document.count({ where: { acquisitionId } })).toBe(0);
  });
});
