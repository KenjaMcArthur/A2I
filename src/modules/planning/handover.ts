import { createHash } from "node:crypto";
import { db } from "@/lib/db";
import type { AcquisitionRole } from "@/generated/prisma/enums";
import { getAssessment } from "@/modules/assessment/queries";
import { getProfile } from "@/modules/knowledge-base/profile";
import { formatNumber } from "@/modules/knowledge-base/values";
import { requireAcquisitionAccess } from "@/security/access";
import { PlanningError } from "./errors";
import { getObligations } from "./obligations";
import { getReadiness } from "./readiness";

/**
 * The M&A handover (FR-21): one page that tells the Integration Manager what the deal team knows. It is assembled
 * from approved records only, so it never says more than people have approved. The Integration Manager acknowledges
 * it; the acknowledgement keeps a copy of what it contained, and the page shows when the content has changed since.
 */
const IM_ONLY: AcquisitionRole[] = ["INTEGRATION_MANAGER"];

const BASELINE_FIELDS = ["revenue", "ebitda", "ebitda_margin_pct", "recurring_revenue_pct", "grr_pct", "nrr_pct", "customer_count", "employee_count"];

export async function buildHandover(actorId: string, acquisitionId: string) {
  const [assessment, profile, obligations, readiness] = await Promise.all([
    getAssessment(actorId, acquisitionId),
    getProfile(actorId, acquisitionId),
    getObligations(actorId, acquisitionId),
    getReadiness(actorId, acquisitionId),
  ]);
  const approvedThesis = assessment.thesis.filter((t) => t.status === "APPROVED");
  const approvedFindings = assessment.findings.filter((f) => f.status === "APPROVED");

  const content = {
    thesis: approvedThesis.filter((t) => t.kind !== "ASSUMPTION").map((t) => ({ kind: t.kind, title: t.title, measure: t.successMeasure })),
    assumptions: approvedThesis.filter((t) => t.kind === "ASSUMPTION").map((t) => t.title),
    baseline: BASELINE_FIELDS.flatMap((key) => {
      const f = profile.fields.find((x) => x.field.key === key);
      const latest = f?.approved[0];
      return f && latest ? [{ label: f.field.label, value: formatNumber(latest.valueNumber, latest.unit) ?? latest.valueText, period: latest.period }] : [];
    }),
    dueDiligence: {
      percent: assessment.ddCompleteness.percent,
      criticalOutstanding: assessment.ddCompleteness.criticalOutstanding,
      openCritical: assessment.questions.filter((q) => q.priority === "CRITICAL" && (q.status === "OPEN" || q.status === "ANSWERED")).map((q) => `${q.libraryKey}: ${q.text}`),
    },
    gaps: approvedFindings.filter((f) => f.kind !== "STRENGTH").map((f) => `${f.workstreamName}: ${f.title}`),
    risks: assessment.risks
      .filter((r) => r.status === "APPROVED")
      .map((r) => ({ title: r.title, band: r.bandLabel, score: r.score, mitigation: r.mitigation, accepted: Boolean(r.acceptedAt) })),
    commitments: obligations
      .filter((o) => o.status === "APPROVED")
      .map((o) => ({ kind: o.kind, title: o.title, deadline: o.deadlineText, discretionary: o.discretionary })),
    opportunities: approvedFindings.filter((f) => f.kind === "STRENGTH").map((f) => `${f.workstreamName}: ${f.title}`),
    day1Needs: readiness.items.filter((i) => i.critical && !i.resolved).map((i) => i.title),
  };
  const hash = createHash("sha256").update(JSON.stringify(content)).digest("hex");
  return { content, hash };
}

export async function getHandover(actorId: string, acquisitionId: string) {
  const { content, hash } = await buildHandover(actorId, acquisitionId);
  const ack = await db.handoverAcknowledgement.findFirst({ where: { acquisitionId }, orderBy: { createdAt: "desc" } });
  const by = ack ? await db.user.findUnique({ where: { id: ack.acknowledgedById }, select: { name: true } }) : null;
  return {
    content,
    acknowledgement: ack ? { at: ack.createdAt, by: by?.name ?? "Unknown", note: ack.note, current: ack.contentHash === hash } : null,
  };
}

export type Handover = Awaited<ReturnType<typeof getHandover>>;

/** The Integration Manager confirms they have received and read the handover. */
export async function acknowledgeHandover(actorId: string, acquisitionId: string, note: string) {
  await requireAcquisitionAccess(actorId, acquisitionId, IM_ONLY);
  const { content, hash } = await buildHandover(actorId, acquisitionId);
  const latest = await db.handoverAcknowledgement.findFirst({ where: { acquisitionId }, orderBy: { createdAt: "desc" } });
  if (latest?.contentHash === hash) throw new PlanningError("You've already acknowledged this version of the handover.");
  const ack = await db.handoverAcknowledgement.create({ data: { acquisitionId, acknowledgedById: actorId, note: note.trim().slice(0, 1000) || null, contentHash: hash, snapshot: content } });
  await db.auditEvent.create({ data: { acquisitionId, actorId, action: "handover.acknowledged", entityType: "HandoverAcknowledgement", entityId: ack.id, after: { hash } } });
  return ack;
}
