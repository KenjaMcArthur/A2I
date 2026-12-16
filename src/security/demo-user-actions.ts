"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { DEMO_USER_COOKIE } from "./session";

/** Switch the demo user (milestones 0 and 1 only; replaced by real sign-in in milestone 2). */
export async function switchDemoUser(formData: FormData) {
  const userId = String(formData.get("userId") ?? "");
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user) return;
  (await cookies()).set(DEMO_USER_COOKIE, user.id, { httpOnly: true, sameSite: "lax", path: "/" });
  redirect("/");
}
