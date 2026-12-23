import { AccessDeniedError } from "@/security/access";
import { getCurrentUser } from "@/security/session";
import { DECISION_KINDS, getDecisionRegister, registerCsv } from "@/modules/governance/register";

/** Download the decision register (with the page's filters) as a CSV file. */
export async function GET(request: Request, { params }: RouteContext<"/acquisitions/[id]/decisions/csv">) {
  const { id } = await params;
  const user = await getCurrentUser();
  const url = new URL(request.url);
  const kindParam = url.searchParams.get("kind") ?? "";
  const kind = (DECISION_KINDS as readonly string[]).includes(kindParam) ? kindParam : undefined;
  const who = url.searchParams.get("who") || undefined;
  try {
    const { rows } = await getDecisionRegister(user.id, id, { kind, who });
    return new Response(registerCsv(rows), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="decision-register.csv"',
      },
    });
  } catch (e) {
    if (e instanceof AccessDeniedError) return new Response("Not found", { status: 404 });
    throw e;
  }
}
