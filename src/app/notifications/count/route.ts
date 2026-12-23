import { getCurrentUserOrNull } from "@/security/session";
import { unreadNotificationCount } from "@/modules/collaboration/service";

/** Unread notifications for the signed-in person (0 when signed out). Read by the bell after each page change. */
export async function GET() {
  const user = await getCurrentUserOrNull();
  const unread = user ? await unreadNotificationCount(user.id) : 0;
  return Response.json({ signedIn: Boolean(user), unread }, { headers: { "Cache-Control": "no-store" } });
}
