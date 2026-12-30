import type { NextRequest } from "next/server";
import { AccessDeniedError } from "@/security/access";
import { getCurrentUser } from "@/security/session";
import { openOriginal } from "@/modules/documents/originals";
import { VaultError } from "@/modules/documents/vault";

/** Open the original document: a PDF opens in the browser, Word and Excel files download. Every opening is logged. */
export async function GET(_req: NextRequest, ctx: RouteContext<"/acquisitions/[id]/documents/[versionId]/file">) {
  const { id, versionId } = await ctx.params;
  const user = await getCurrentUser();
  try {
    const original = await openOriginal(user.id, id, versionId);
    if (!original) return new Response("Not found", { status: 404 });
    const how = original.mimeType === "application/pdf" ? "inline" : "attachment";
    return new Response(new Uint8Array(original.file), {
      headers: {
        "Content-Type": original.mimeType,
        // The file name came from whoever uploaded it, so it is encoded rather than pasted into the header.
        "Content-Disposition": `${how}; filename*=UTF-8''${encodeURIComponent(original.fileName).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    if (e instanceof AccessDeniedError) return new Response("Not found", { status: 404 });
    if (e instanceof VaultError) return new Response(e.message, { status: 500 });
    throw e;
  }
}
