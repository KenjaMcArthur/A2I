import type { NextRequest } from "next/server";
import { AccessDeniedError } from "@/security/access";
import { getCurrentUser } from "@/security/session";
import { exportPdf } from "@/modules/presentation/service";
import { StudioError } from "@/modules/presentation/studio";

/** Download the slide tables as a PDF (decision D-27). */
export async function GET(_req: NextRequest, ctx: RouteContext<"/acquisitions/[id]/presentation/pdf">) {
  const { id } = await ctx.params;
  const user = await getCurrentUser();
  try {
    const { file, fileName } = await exportPdf(user.id, id);
    return new Response(new Uint8Array(file), {
      headers: {
        "Content-Type": "application/pdf",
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
