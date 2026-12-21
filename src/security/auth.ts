import { createHash, randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { verifyPassword } from "./password";

/**
 * Sign-in and sessions (milestone 2, decision D-06). Plain functions with no Next.js imports, so they
 * can be tested directly. `session.ts` connects them to the browser cookie.
 */
export const SESSION_HOURS = 8;
export const MAX_FAILED_SIGN_INS = 5;
export const LOCK_MINUTES = 15;

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export class SignInError extends Error {
  constructor(message = "Email or password is incorrect.") {
    super(message);
    this.name = "SignInError";
  }
}

// A well-formed hash that matches no password. Checking against it when the email is unknown makes
// that answer take as long as a real check, so timing doesn't reveal who has an account.
const DUMMY_HASH = ["scrypt", 16384, 8, 1, "0".repeat(32), "0".repeat(128)].join("$");

/**
 * Check an email and password. The same message is used for an unknown email and a wrong password,
 * so the form can't be used to find out who has an account. Repeated failures lock the account briefly.
 */
export async function checkCredentials(email: string, password: string, now = new Date()) {
  const user = await db.user.findUnique({ where: { email: email.trim().toLowerCase() } });
  if (!user || !user.passwordHash) {
    await verifyPassword(password, DUMMY_HASH);
    throw new SignInError();
  }
  if (user.lockedUntil && user.lockedUntil > now) {
    throw new SignInError("Too many failed attempts. Wait 15 minutes, then try again.");
  }
  if (!(await verifyPassword(password, user.passwordHash))) {
    const failed = user.failedSignIns + 1;
    const lock = failed >= MAX_FAILED_SIGN_INS;
    await db.user.update({
      where: { id: user.id },
      data: { failedSignIns: lock ? 0 : failed, lockedUntil: lock ? new Date(now.getTime() + LOCK_MINUTES * 60_000) : null },
    });
    await db.auditEvent.create({
      data: { actorId: user.id, action: lock ? "auth.locked" : "auth.failed", entityType: "User", entityId: user.id },
    });
    throw new SignInError();
  }
  await db.user.update({ where: { id: user.id }, data: { failedSignIns: 0, lockedUntil: null } });
  return user;
}

/** Start a session; returns the random token for the cookie (only its hash is stored). */
export async function startSession(userId: string, now = new Date()) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(now.getTime() + SESSION_HOURS * 3_600_000);
  await db.session.create({ data: { userId, tokenHash: hashToken(token), expiresAt } });
  await db.auditEvent.create({ data: { actorId: userId, action: "auth.signed_in", entityType: "User", entityId: userId } });
  return { token, expiresAt };
}

/** The user for a session token, or null if it is unknown or expired. */
export async function userForToken(token: string | undefined, now = new Date()) {
  if (!token) return null;
  const session = await db.session.findUnique({ where: { tokenHash: hashToken(token) }, include: { user: true } });
  if (!session || session.expiresAt <= now) return null;
  return session.user;
}

export async function endSession(token: string | undefined) {
  if (!token) return;
  const session = await db.session.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!session) return;
  await db.session.delete({ where: { id: session.id } });
  await db.auditEvent.create({
    data: { actorId: session.userId, action: "auth.signed_out", entityType: "User", entityId: session.userId },
  });
}
