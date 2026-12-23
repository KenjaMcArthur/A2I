import { db } from "@/lib/db";
import { requireAcquisitionAccess } from "@/security/access";
import { getProfile } from "@/modules/knowledge-base/profile";
import { buildDeckContent, DECK_VERSION } from "./deck-data";
import { buildPptx } from "./build-pptx";
import { buildAssessmentSlides } from "./assessment-slides";
import { getAssessment } from "@/modules/assessment/queries";
import { getIntegration } from "@/modules/planning/queries";
import { getObligations } from "@/modules/planning/obligations";
import { getReadiness } from "@/modules/planning/readiness";
import { getGates } from "@/modules/planning/gates";
import { buildIntegrationSlides } from "./integration-slides";
import { getGrowth } from "@/modules/growth/queries";
import { getRoadmap } from "@/modules/growth/roadmap";
import { buildValueSlides } from "./value-slides";
import { buildClosingSlides, executiveSummarySlide } from "./closing-slides";
import { getHandover } from "@/modules/planning/handover";


/** Slide content for the Presentation Studio preview and the export (approved records only), in slide order. */
export async function getDeckPreview(actorId: string, acquisitionId: string) {
  const [profile, assessment, integration, obligations, readiness, gates, growth, roadmap, handover] = await Promise.all([
    getProfile(actorId, acquisitionId),
    getAssessment(actorId, acquisitionId),
    getIntegration(actorId, acquisitionId),
    getObligations(actorId, acquisitionId),
    getReadiness(actorId, acquisitionId),
    getGates(actorId, acquisitionId),
    getGrowth(actorId, acquisitionId),
    getRoadmap(actorId, acquisitionId),
    getHandover(actorId, acquisitionId),
  ]);
  const integrationSlides = buildIntegrationSlides({
    completion: integration.completion,
    mandate: integration.mandate,
    tom: integration.tomRows,
    activities: integration.plan,
    obligations,
    readiness: readiness.items,
    planApproval: gates.lastApproval,
  });
  const valueSlides = buildValueSlides({
    activities: integration.plan,
    opportunities: growth.opportunities,
    ranking: growth.ranking,
    roadmap: roadmap.items,
    envelope: { contingencyPct: growth.envelope.contingencyPct, totals: growth.envelope.totals, approval: growth.envelope.approval },
    margin: growth.margin,
  });
  const refs = new Map(integration.plan.map((a) => [a.ref, a.workstream]));
  const closingSlides = buildClosingSlides({
    completion: integration.completion,
    findings: assessment.findings,
    risks: assessment.risks,
    thesis: assessment.thesis,
    criticalDdOpen: assessment.questions.filter((q) => q.priority === "CRITICAL" && q.status === "OPEN").length,
    activities: integration.plan.map((a) => ({ ...a, prerequisites: a.prerequisites.map((p) => ({ ref: p.ref, workstream: refs.get(p.ref) ?? a.workstream })) })),
    readiness: readiness.items,
    mandate: integration.mandate,
    tom: integration.tomRows.map((t) => ({ approved: Boolean(t.approved), proposed: Boolean(t.proposed) })),
    opportunities: growth.opportunities,
    planApproval: gates.lastApproval,
    envelopeApproval: growth.envelope.approval,
    handoverAck: handover.acknowledgement,
  });
  const slides = [...buildDeckContent(profile), ...buildAssessmentSlides(assessment), ...integrationSlides, ...valueSlides, ...closingSlides];
  return [executiveSummarySlide(slides), ...slides].sort((a, b) => a.number - b.number);
}

/** Build the PowerPoint file. Any member may export; every export is recorded in the audit log. */
export async function exportDeck(actorId: string, acquisitionId: string) {
  const { acquisition, user } = await requireAcquisitionAccess(actorId, acquisitionId).then(async (m) => ({
    acquisition: m.acquisition,
    user: await db.user.findUniqueOrThrow({ where: { id: actorId } }),
  }));
  const slides = await getDeckPreview(actorId, acquisitionId);
  const file = await buildPptx(slides, { codeName: acquisition.codeName, generatedAt: new Date(), generatedBy: user.name });
  await db.auditEvent.create({
    data: {
      acquisitionId,
      actorId,
      action: "deck.exported",
      entityType: "Acquisition",
      entityId: acquisitionId,
      after: { deckVersion: DECK_VERSION, slides: slides.map((s) => ({ number: s.number, draft: s.isDraft })) },
    },
  });
  const safeName = acquisition.codeName.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return { file, fileName: `${safeName}-executive-deck.pptx` };
}
