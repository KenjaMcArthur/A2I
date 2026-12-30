import type { NextRequest } from "next/server";
import { AccessDeniedError } from "@/security/access";
import { getCurrentUser } from "@/security/session";
import { exportForCanva } from "@/modules/presentation/service";
import { StudioError } from "@/modules/presentation/studio";

/**
 * Download the deck in the form Canva can import (decision D-32). A POST, unlike the other downloads, because the
 * form carries the person's confirmation that the deal is synthetic.
 */
export async function POST(req: NextRequest, ctx: RouteContext<"/acquisitions/[id]/presentation/canva">) {
  const { id } = await ctx.params;
  const user = await getCurrentUser();
  try {
    const form = await req.formData();
    const { file, fileName } = await exportForCanva(user.id, id, form.get("synthetic") === "yes");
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
