import type { NextRequest } from "next/server";
import { AccessDeniedError } from "@/security/access";
import { getCurrentUser } from "@/security/session";
import { exportDeck } from "@/modules/presentation/service";
import { StudioError } from "@/modules/presentation/studio";

/** Download the executive deck as an editable PowerPoint file. */
export async function GET(_req: NextRequest, ctx: RouteContext<"/acquisitions/[id]/presentation/deck">) {
  const { id } = await ctx.params;
  const user = await getCurrentUser();
  try {
    const { file, fileName } = await exportDeck(user.id, id);
    return new Response(new Uint8Array(file), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "Content-Disposition": `attachment; filename="${fileName}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    if (e instanceof AccessDeniedError) return new Response("Not found", { status: 404 });
    if (e instanceof StudioError) return new Response(e.message, { status: 400 });
    throw e;
  }
}
