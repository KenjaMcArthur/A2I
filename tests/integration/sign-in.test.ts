import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { checkCredentials, endSession, hashToken, MAX_FAILED_SIGN_INS, SignInError, startSession, userForToken } from "@/security/auth";
import { hashPassword, passwordProblem, verifyPassword } from "@/security/password";
import { resetDatabase } from "../support/fixtures";

const PASSWORD = "correct horse battery";
let users: Awaited<ReturnType<typeof resetDatabase>>;

beforeEach(async () => {
  users = await resetDatabase();
  await db.user.update({ where: { id: users.im.id }, data: { passwordHash: await hashPassword(PASSWORD) } });
});

afterAll(async () => {
  await db.$disconnect();
});

describe("passwords", () => {
  it("are stored as salted scrypt hashes and verified in constant time", async () => {
    const a = await hashPassword(PASSWORD);
    const b = await hashPassword(PASSWORD);
    expect(a).not.toContain(PASSWORD);
    expect(a).not.toBe(b); // different salt each time
    expect(await verifyPassword(PASSWORD, a)).toBe(true);
    expect(await verifyPassword("wrong password!", a)).toBe(false);
    expect(await verifyPassword(PASSWORD, "garbage")).toBe(false);
  });

  it("need at least 12 characters", () => {
    expect(passwordProblem("short")).toMatch(/12/);
    expect(passwordProblem(PASSWORD)).toBeNull();
  });
});

describe("signing in", () => {
  it("accepts the right password, case-insensitive email", async () => {
    const user = await checkCredentials("IM@test.example", PASSWORD);
    expect(user.id).toBe(users.im.id);
  });

  it("gives the same answer for an unknown email and a wrong password", async () => {
    const unknown = await checkCredentials("nobody@test.example", PASSWORD).catch((e) => e);
    const wrong = await checkCredentials("im@test.example", "wrong password!").catch((e) => e);
    expect(unknown).toBeInstanceOf(SignInError);
    expect(wrong.message).toBe(unknown.message);
  });

  it("refuses users without a password", async () => {
    await expect(checkCredentials("pd@test.example", "anything at all")).rejects.toThrow(SignInError);
  });

  it(`locks the account after ${MAX_FAILED_SIGN_INS} failures, even for the right password, and audits it`, async () => {
    for (let i = 0; i < MAX_FAILED_SIGN_INS; i++) await checkCredentials("im@test.example", "wrong password!").catch(() => null);
    await expect(checkCredentials("im@test.example", PASSWORD)).rejects.toThrow("Too many failed attempts");
    expect(await db.auditEvent.count({ where: { action: "auth.locked", actorId: users.im.id } })).toBe(1);

    const later = new Date(Date.now() + 16 * 60_000);
    expect((await checkCredentials("im@test.example", PASSWORD, later)).id).toBe(users.im.id);
  });
});

describe("sessions", () => {
  it("store only a hash of the token, expire, and end on sign-out", async () => {
    const { token, expiresAt } = await startSession(users.im.id);
    const row = await db.session.findFirstOrThrow({ where: { userId: users.im.id } });
    expect(row.tokenHash).toBe(hashToken(token));
    expect(row.tokenHash).not.toBe(token);

    expect((await userForToken(token))?.id).toBe(users.im.id);
    expect(await userForToken(token, new Date(expiresAt.getTime() + 1))).toBeNull();
    expect(await userForToken("made-up-token")).toBeNull();
    expect(await userForToken(undefined)).toBeNull();

    await endSession(token);
    expect(await userForToken(token)).toBeNull();
    expect(await db.auditEvent.count({ where: { actorId: users.im.id, action: { in: ["auth.signed_in", "auth.signed_out"] } } })).toBe(2);
  });
});
