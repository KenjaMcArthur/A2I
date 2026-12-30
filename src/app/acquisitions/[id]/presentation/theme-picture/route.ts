import type { NextRequest } from "next/server";
import { AccessDeniedError } from "@/security/access";
import { getCurrentUser } from "@/security/session";
import { templatePicture } from "@/modules/presentation/theme-service";

/** A picture from an uploaded template, such as its logo: /presentation/theme-picture?template=…&picture=0 */
export async function GET(req: NextRequest, ctx: RouteContext<"/acquisitions/[id]/presentation/theme-picture">) {
  const { id } = await ctx.params;
  const user = await getCurrentUser();
  const query = req.nextUrl.searchParams;
  try {
    const found = await templatePicture(user.id, id, query.get("template") ?? "", Number(query.get("picture") ?? NaN));
    if (!found) return new Response("Not found", { status: 404 });
    return new Response(new Uint8Array(found.data), {
      headers: {
        "Content-Type": found.type,
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'",
        // A template never changes once uploaded, so this person's browser may keep the picture for a day.
        "Cache-Control": "private, max-age=86400",
      },
    });
  } catch (e) {
    if (e instanceof AccessDeniedError) return new Response("Not found", { status: 404 });
    throw e;
  }
}
