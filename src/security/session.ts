import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { io } from "next/cache";
import { userForToken } from "./auth";

/**
 * The signed-in user for this request (milestone 2 replaces the demo user switcher, decision D-06).
 *
 * The browser holds a random session token in an httpOnly cookie (JavaScript in the page can't read it).
 * The database stores only the token's hash. No valid session: the user is sent to the sign-in page.
 * Every page, server action and download calls this, close to the data, rather than relying on a layout.
 */
export const SESSION_COOKIE = "a2ik-session";

export const getCurrentUserOrNull = cache(async () => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  // The expiry check reads the clock. io() tells Next.js this is per-request work, so the
  // time is never baked into a prerendered page.
  await io();
  return userForToken(token);
});

export async function getCurrentUser() {
  const user = await getCurrentUserOrNull();
  if (!user) redirect("/sign-in");
  return user;
}
