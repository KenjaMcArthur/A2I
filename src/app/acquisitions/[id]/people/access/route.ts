import { AccessDeniedError, PEOPLE_ROLES, requireAcquisitionAccess } from "@/security/access";
import { getCurrentUserOrNull } from "@/security/session";

/** May the signed-in person open this deal's People page? The menu asks, so the link is hidden from everyone else. */
export async function GET(_request: Request, { params }: RouteContext<"/acquisitions/[id]/people/access">) {
  const { id } = await params;
  const user = await getCurrentUserOrNull();
  let allowed = false;
  if (user) {
    try {
      // Acquired leadership gets the link too, once released: they see only messages shared with them.
      await requireAcquisitionAccess(user.id, id, [...PEOPLE_ROLES, "ACQUIRED_LEADERSHIP"]);
      allowed = true;
    } catch (e) {
      if (!(e instanceof AccessDeniedError)) throw e;
    }
  }
  return Response.json({ allowed }, { headers: { "Cache-Control": "no-store" } });
}
