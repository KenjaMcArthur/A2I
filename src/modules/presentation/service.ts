import { randomBytes } from "node:crypto";
import path from "node:path";
import { db } from "@/lib/db";
import { EDITOR_ROLES, requireAcquisitionAccess } from "@/security/access";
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
import { getCaseForDeck } from "@/modules/investment-case/queries";
import { getPeopleForDeck } from "@/modules/people/queries";
import { getHandover } from "@/modules/planning/handover";
import { rememberFigures } from "./slide-edits";
import { approveDeck, loadStudio, StudioError } from "./studio";
import { getDeckStyle } from "./theme-service";
import { buildPdf } from "./build-pdf";
import { buildXlsx } from "./build-xlsx";
import { compareDecks } from "./compare-decks";
import { openWithDefaultApp, saveDeck } from "./open-deck";
import { readPptx, type DeckSlide } from "./read-pptx";

/** Slide content for the Presentation Studio preview and the export (approved records only), in slide order. */
export async function getDeckPreview(actorId: string, acquisitionId: string) {
  const [profile, assessment, integration, obligations, readiness, gates, growth, roadmap, handover, people, investmentCase] = await Promise.all([
    getProfile(actorId, acquisitionId),
    getAssessment(actorId, acquisitionId),
    getIntegration(actorId, acquisitionId),
    getObligations(actorId, acquisitionId),
    getReadiness(actorId, acquisitionId),
    getGates(actorId, acquisitionId),
    getGrowth(actorId, acquisitionId),
    getRoadmap(actorId, acquisitionId),
    getHandover(actorId, acquisitionId),
    getPeopleForDeck(actorId, acquisitionId),
    getCaseForDeck(actorId, acquisitionId),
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
    people,
    investmentCase,
  });
  const slides = [...buildDeckContent(profile), ...buildAssessmentSlides(assessment), ...integrationSlides, ...valueSlides, ...closingSlides];
  return [executiveSummarySlide(slides), ...slides].sort((a, b) => a.number - b.number);
}

/** The Studio: code-built slides with people's titles and choices, warnings and the approval state. */
export async function getStudio(actorId: string, acquisitionId: string) {
  return loadStudio(actorId, acquisitionId, () => getDeckPreview(actorId, acquisitionId));
}

/** After words are saved (or confirmed as still right), note the figures they were written against. */
export async function notePresentFigures(actorId: string, acquisitionId: string, slideNumber: number, confirmed = false) {
  await rememberFigures(actorId, acquisitionId, slideNumber, await getDeckPreview(actorId, acquisitionId), confirmed);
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

/** Build one PowerPoint copy with its own reference, which is printed in the file (decision D-32). */
async function buildDeckCopy(actorId: string, acquisitionId: string, { forCanva = false } = {}) {
  const c = await exportContent(actorId, acquisitionId);
  if (c.slides.length === 0) throw new StudioError("Every slide is left out. Include at least one slide to export.");
  if (forCanva && !c.matches) throw new StudioError("Only an approved deck can go to Canva. Ask the Portfolio Director to approve this version first.");
  const style = await getDeckStyle(actorId, acquisitionId);
  const ref = `A2IK-${randomBytes(4).toString("hex").toUpperCase()}`;
  const generatedAt = new Date();
  const file = await buildPptx(c.slides, { codeName: c.acquisition.codeName, generatedAt, generatedBy: c.user.name, versionLabel: c.versionLabel, ref }, { forCanva, style });
  return { c, ref, file, generatedAt, theme: style.look.name };
}

/** Keep what a copy said, so an edited one can be compared with it later, and record the export in the audit log. */
async function recordDeckCopy(actorId: string, acquisitionId: string, action: string, copy: Awaited<ReturnType<typeof buildDeckCopy>>, fileName: string, extra: object = {}) {
  const { slides } = await readPptx(copy.file);
  await db.deckCopy.create({ data: { ref: copy.ref, acquisitionId, fileName, versionLabel: copy.c.versionLabel, slides, createdById: actorId } });
  await audit(actorId, acquisitionId, action, copy.c, { ref: copy.ref, fileName, theme: copy.theme, ...extra });
}

/** Build the PowerPoint file for download. Any member may export; every export is recorded in the audit log. */
export async function exportDeck(actorId: string, acquisitionId: string) {
  const copy = await buildDeckCopy(actorId, acquisitionId);
  const fileName = `${copy.c.safeName}-executive-deck.pptx`;
  await recordDeckCopy(actorId, acquisitionId, "deck.exported", copy, fileName);
  return { file: copy.file, fileName };
}

/**
 * "Download for Canva" (decision D-32 part 2): a PowerPoint file Canva can import, which the person uploads to
 * Canva by hand. That puts the deck on another company's servers, so it needs the approved version, an Integration
 * Manager or Portfolio Director, and that person's confirmation that the deal is synthetic. All three are audited.
 */
export async function exportForCanva(actorId: string, acquisitionId: string, confirmedSynthetic: boolean) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  if (!confirmedSynthetic) throw new StudioError("Tick the box to confirm this deal holds synthetic data only.");
  const copy = await buildDeckCopy(actorId, acquisitionId, { forCanva: true });
  const fileName = `${copy.c.safeName}-deck-for-canva.pptx`;
  await recordDeckCopy(actorId, acquisitionId, "deck.canva_exported", copy, fileName, { confirmedSynthetic });
  return { file: copy.file, fileName };
}

/**
 * "Open in PowerPoint": the same deck as the download, saved as a new file on this PC and opened there.
 * Whether the visitor is on this PC is checked by the server action (canOpenHere), not here.
 */
export async function openDeckInPowerPoint(actorId: string, acquisitionId: string, open: (fullPath: string) => Promise<boolean> = openWithDefaultApp) {
  const copy = await buildDeckCopy(actorId, acquisitionId);
  const name = copy.c.safeName.slice(0, 60) || "Deal";
  const version = copy.c.approvedVersion ? `approved-v${copy.c.approvedVersion}` : "not-approved";
  const fileName = `${name}-deck-${version}-${fileStamp(copy.generatedAt)}-${copy.ref}.pptx`;
  const fullPath = await saveDeck(copy.file, fileName);
  await recordDeckCopy(actorId, acquisitionId, "deck.opened_in_powerpoint", copy, fileName, { folder: path.dirname(fullPath) });
  return { fullPath, opened: await open(fullPath) };
}

/** Date and time for a file name, such as 2026-12-30-1431, in the PC's own time zone. */
function fileStamp(d: Date): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}`;
}

/**
 * "Check a returned deck": list what changed between an edited PowerPoint file and the copy A2IK sent. The file is
 * read in memory and not kept, and no record changes. Only Integration Managers and Portfolio Directors can check,
 * because the copy that was sent may hold facts from documents other roles can't see.
 */
export async function checkReturnedDeck(actorId: string, acquisitionId: string, fileName: string, data: Uint8Array) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  if (!/\.pptx$/i.test(fileName)) throw new StudioError("Choose a PowerPoint file that ends in .pptx.");
  const returned = await readPptx(data);
  const copy = returned.ref ? await db.deckCopy.findFirst({ where: { ref: returned.ref, acquisitionId } }) : null;
  if (!copy) {
    throw new StudioError("A2IK doesn't recognise this file as a deck sent from this acquisition. It looks for the reference in the footer (A2IK- and 8 characters). Decks exported before 30 December 2026 don't have one.");
  }
  const sender = await db.user.findUnique({ where: { id: copy.createdById }, select: { name: true } });
  const comparison = compareDecks(copy.slides as DeckSlide[], returned.slides);
  await db.auditEvent.create({
    data: {
      acquisitionId,
      actorId,
      action: "deck.returned_checked",
      entityType: "DeckCopy",
      entityId: copy.id,
      after: { ref: copy.ref, fileName: fileName.slice(0, 200), changes: comparison.changes.length, missingSlides: comparison.missingSlides, addedSlides: comparison.addedSlides },
    },
  });
  return { ...comparison, ref: copy.ref, sentAt: copy.createdAt, sentBy: sender?.name ?? "Unknown", versionLabel: copy.versionLabel };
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

async function audit(actorId: string, acquisitionId: string, action: string, c: Awaited<ReturnType<typeof exportContent>>, extra: object = {}) {
  await db.auditEvent.create({
    data: {
      acquisitionId,
      actorId,
      action,
      entityType: "Acquisition",
      entityId: acquisitionId,
      after: { deckVersion: DECK_VERSION, hash: c.hash, approvedVersion: c.approvedVersion, slides: c.slides.map((s) => ({ number: s.number, draft: s.isDraft })), ...extra },
    },
  });
}
