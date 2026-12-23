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
import { approveDeck, loadStudio, StudioError } from "./studio";
import { buildPdf } from "./build-pdf";
import { buildXlsx } from "./build-xlsx";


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

/** The Studio: code-built slides with people's titles and choices, warnings and the approval state. */
export async function getStudio(actorId: string, acquisitionId: string) {
  return loadStudio(actorId, acquisitionId, () => getDeckPreview(actorId, acquisitionId));
}

export async function approveDeckVersion(actorId: string, acquisitionId: string, note: string) {
  return approveDeck(actorId, acquisitionId, note, () => getDeckPreview(actorId, acquisitionId));
}

/** What goes into an export: the included slides, and a label that says whether they match the approved version. */
async function exportContent(actorId: string, acquisitionId: string) {
  const acquisition = (await requireAcquisitionAccess(actorId, acquisitionId)).acquisition;
  const user = await db.user.findUniqueOrThrow({ where: { id: actorId } });
  const studio = await getStudio(actorId, acquisitionId);
  const slides = studio.slides.filter((s) => s.included);
  const matches = studio.approval?.current === true;
  const versionLabel = matches ? `Approved version ${studio.approval!.version}` : "Not an approved version";
  const safeName = acquisition.codeName.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return { acquisition, user, slides, hash: studio.hash, matches, approvedVersion: matches ? studio.approval!.version : null, versionLabel, safeName };
}

/** Build the PowerPoint file. Any member may export; every export is recorded in the audit log. */
export async function exportDeck(actorId: string, acquisitionId: string) {
  const c = await exportContent(actorId, acquisitionId);
  if (c.slides.length === 0) throw new StudioError("Every slide is left out. Include at least one slide to export.");
  const file = await buildPptx(c.slides, { codeName: c.acquisition.codeName, generatedAt: new Date(), generatedBy: c.user.name, versionLabel: c.versionLabel });
  await audit(actorId, acquisitionId, "deck.exported", c);
  return { file, fileName: `${c.safeName}-executive-deck.pptx` };
}

/** The slide tables as an Excel workbook (decision D-23), from the same content as the PowerPoint. */
export async function exportWorkbook(actorId: string, acquisitionId: string) {
  const c = await exportContent(actorId, acquisitionId);
  if (c.slides.length === 0) throw new StudioError("Every slide is left out. Include at least one slide to export.");
  const file = await buildXlsx(c.slides, { codeName: c.acquisition.codeName, generatedAt: new Date(), generatedBy: c.user.name, versionLabel: c.versionLabel });
  await audit(actorId, acquisitionId, "deck.excel_exported", c);
  return { file, fileName: `${c.safeName}-deck-tables.xlsx` };
}

/** The slide tables as a PDF (decision D-27), from the same content as the PowerPoint and Excel files. */
export async function exportPdf(actorId: string, acquisitionId: string) {
  const c = await exportContent(actorId, acquisitionId);
  if (c.slides.length === 0) throw new StudioError("Every slide is left out. Include at least one slide to export.");
  const file = await buildPdf(c.slides, { codeName: c.acquisition.codeName, generatedAt: new Date(), generatedBy: c.user.name, versionLabel: c.versionLabel });
  await audit(actorId, acquisitionId, "deck.pdf_exported", c);
  return { file, fileName: `${c.safeName}-deck-tables.pdf` };
}

async function audit(actorId: string, acquisitionId: string, action: string, c: Awaited<ReturnType<typeof exportContent>>) {
  await db.auditEvent.create({
    data: {
      acquisitionId,
      actorId,
      action,
      entityType: "Acquisition",
      entityId: acquisitionId,
      after: { deckVersion: DECK_VERSION, hash: c.hash, approvedVersion: c.approvedVersion, slides: c.slides.map((s) => ({ number: s.number, draft: s.isDraft })) },
    },
  });
}
