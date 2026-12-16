"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { checkCredentials, endSession, SignInError, startSession } from "./auth";
import { SESSION_COOKIE } from "./session";

export type SignInState = { error?: string; email?: string };

export async function signInAction(_prev: SignInState, formData: FormData): Promise<SignInState> {
  const email = String(formData.get("email") ?? "");
  const password = String(formData.get("password") ?? "");
  if (!email || !password) return { error: "Enter your email and password.", email };

  let session: Awaited<ReturnType<typeof startSession>>;
  try {
    const user = await checkCredentials(email, password);
    session = await startSession(user.id);
  } catch (e) {
    if (e instanceof SignInError) return { error: e.message, email };
    throw e;
  }
  (await cookies()).set(SESSION_COOKIE, session.token, {
    httpOnly: true, // not readable by JavaScript in the page
    secure: process.env.NODE_ENV === "production", // HTTPS only when deployed (localhost is treated as secure)
    sameSite: "lax", // not sent on cross-site form posts
    path: "/",
    expires: session.expiresAt,
  });
  redirect("/");
}

export async function signOutAction() {
  const store = await cookies();
  await endSession(store.get(SESSION_COOKIE)?.value);
  store.delete(SESSION_COOKIE);
  redirect("/sign-in");
}
