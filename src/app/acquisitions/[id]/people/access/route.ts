import { AccessDeniedError } from "@/security/access";
import { getCurrentUserOrNull } from "@/security/session";
import { requirePeopleAccess } from "@/modules/people/access";

/** May the signed-in person open this deal's People page? The menu asks, so the link is hidden from everyone else. */
export async function GET(_request: Request, { params }: RouteContext<"/acquisitions/[id]/people/access">) {
  const { id } = await params;
  const user = await getCurrentUserOrNull();
  let allowed = false;
  if (user) {
    try {
      await requirePeopleAccess(user.id, id);
      allowed = true;
    } catch (e) {
      if (!(e instanceof AccessDeniedError)) throw e;
    }
  }
  return Response.json({ allowed }, { headers: { "Cache-Control": "no-store" } });
}
