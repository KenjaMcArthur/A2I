import { redirect } from "next/navigation";
import { getCurrentUser } from "@/security/session";
import { openNotification } from "@/modules/collaboration/service";

/** Mark one of your notifications read and go to what it points at. Someone else's notification: back to the list. */
export async function GET(_request: Request, { params }: RouteContext<"/notifications/[notificationId]">) {
  const { notificationId } = await params;
  const user = await getCurrentUser();
  const href = await openNotification(user.id, notificationId);
  // The stored link is always one A2IK made (a path inside the app); refuse anything else.
  redirect(href && href.startsWith("/acquisitions/") ? href : "/notifications");
}
