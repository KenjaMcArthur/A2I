import { notFound } from "next/navigation";
import { AccessDeniedError, requireAcquisitionAccess } from "@/security/access";
import { getCurrentUser } from "@/security/session";

/** Load an acquisition for the current user, or show "not found" if they have no access. */
export async function loadAcquisitionForPage(id: string) {
  const user = await getCurrentUser();
  try {
    return await requireAcquisitionAccess(user.id, id);
  } catch (e) {
    if (e instanceof AccessDeniedError) notFound();
    throw e;
  }
}
