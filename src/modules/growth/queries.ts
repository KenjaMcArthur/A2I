import { db } from "@/lib/db";
import { workstreamName } from "@/modules/assessment/library";
import { citationsVisibleTo, controlledRecordsVisibleTo, requireAcquisitionAccessWithLevels } from "@/security/access";
import { approvedGrossMargin, caseInputs, caseResults, envelopeApprovalStatus, envelopeContent, envelopeProblems } from "./economics";
import { OPPORTUNITY_TYPES, SCENARIOS, opportunityType } from "./library";
import { findOverlaps, PRIORITY_FORMULA, rankInitiatives } from "./scoring";

/** Everything the Value Creation page needs for one acquisition. Any member can read it. */
export async function getGrowth(actorId: string, acquisitionId: string) {
  // Records drawn from documents follow the person's document levels (FR-27, milestone 8).
  const membership = await requireAcquisitionAccessWithLevels(actorId, acquisitionId);
  const { levels } = membership;
  const [opps, margin, thesis, findings, versions, env, problems, approval] = await Promise.all([
    db.opportunity.findMany({
      where: { acquisitionId, status: { not: "SUPERSEDED" }, ...citationsVisibleTo(levels) },
      include: { cases: true, citations: { include: { chunk: { select: { locator: true, versionId: true, version: { select: { document: { select: { title: true } } } } } } } } },
      orderBy: { ref: "asc" },
    }),
    approvedGrossMargin(acquisitionId),
    db.thesisItem.findMany({ where: { acquisitionId, status: "APPROVED", ...citationsVisibleTo(levels) }, select: { id: true, kind: true, title: true }, orderBy: { createdAt: "asc" } }),
    db.finding.findMany({ where: { acquisitionId, status: "APPROVED", ...controlledRecordsVisibleTo(levels) }, select: { id: true, kind: true, title: true }, orderBy: { createdAt: "asc" } }),
    db.documentVersion.findMany({ where: { acquisitionId, parseStatus: "PARSED", document: { confidentiality: { in: levels } } }, select: { id: true, document: { select: { title: true } } }, orderBy: { createdAt: "asc" } }),
    envelopeContent(acquisitionId),
    envelopeProblems(acquisitionId),
    envelopeApprovalStatus(acquisitionId),
  ]);
  const thesisById = new Map(thesis.map((t) => [t.id, t]));
  const findingById = new Map(findings.map((f) => [f.id, f]));

  const opportunities = opps.map((o) => {
    const cases = SCENARIOS.map((scenario) => {
      const row = o.cases.find((c) => c.scenario === scenario)!;
      return { ...row, results: caseResults(caseInputs(row, o.benefitType, margin?.value ?? null), scenario === "BASE") };
    });
    return {
      ...o,
      typeTitle: opportunityType(o.typeKey)?.title ?? o.typeKey,
      workstreamName: workstreamName(o.workstream),
      link: o.thesisItemId ? { kind: "Thesis", title: thesisById.get(o.thesisItemId)?.title ?? "(no longer approved)" } : { kind: "Finding", title: findingById.get(o.findingId!)?.title ?? "(no longer approved)" },
      cases,
      citations: o.citations.map((c) => ({ quote: c.quote, quoteVerified: c.quoteVerified, locator: c.chunk.locator, versionId: c.chunk.versionId, documentTitle: c.chunk.version.document.title })),
    };
  });

  const live = opportunities.filter((o) => o.status === "PROPOSED" || o.status === "APPROVED");
  return {
    role: membership.role,
    types: OPPORTUNITY_TYPES,
    margin,
    opportunities,
    ranking: rankInitiatives(live),
    priorityFormula: PRIORITY_FORMULA,
    overlaps: findOverlaps(live),
    linkOptions: { thesis, findings },
    documents: versions.map((v) => ({ versionId: v.id, title: v.document.title })),
    envelope: { totals: env.totals, contingencyPct: env.content.contingencyPct, activities: env.activities, initiatives: env.initiatives, problems, approval },
    summary: {
      proposed: opportunities.filter((o) => o.status === "PROPOSED").length,
      approved: opportunities.filter((o) => o.status === "APPROVED").length,
    },
  };
}

export type GrowthView = Awaited<ReturnType<typeof getGrowth>>;
