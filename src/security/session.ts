import { cookies } from "next/headers";
import { db } from "@/lib/db";

/**
 * DEMO-ONLY "session" for milestones 0 and 1 (decision D-06).
 *
 * There is no sign-in yet. The current user is read from a cookie set by the
 * user switcher, falling back to the seeded Integration Manager. This is NOT
 * security: anyone running the app locally can switch user. Real sign-in
 * replaces this file in milestone 2. Access checks elsewhere stay the same.
 */
export const DEMO_USER_COOKIE = "a2ik-demo-user";
export const DEFAULT_DEMO_EMAIL = "integration.manager@northbridge.example";

export async function getCurrentUser() {
  const cookieStore = await cookies();
  const chosenId = cookieStore.get(DEMO_USER_COOKIE)?.value;
  const user =
    (chosenId && (await db.user.findUnique({ where: { id: chosenId } }))) ||
    (await db.user.findUnique({ where: { email: DEFAULT_DEMO_EMAIL } }));
  if (!user) {
    throw new Error("No demo user found. Run: pnpm db:seed (see README).");
  }
  return user;
}
