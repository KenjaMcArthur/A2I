import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { createAcquisition } from "@/modules/acquisitions/service";
import { proposeFromAllDocuments } from "@/modules/assessment/proposals";
import { getAssessment } from "@/modules/assessment/queries";
import { getDiscussion } from "@/modules/collaboration/service";
import { uploadDocument } from "@/modules/documents/service";
import { getGrowth } from "@/modules/growth/queries";
import { getObligations, proposeObligations } from "@/modules/planning/obligations";
import { recordStage } from "@/modules/planning/stages";
import { getDeckPreview } from "@/modules/presentation/service";
import { addMember, setDocumentConfidentiality } from "@/modules/team/service";
import { resetDatabase } from "../support/fixtures";

/**
 * Security pack (milestone 8): records drawn from documents follow the person's document levels and deal stage
 * (FR-27) on every page, not only the Documents page: Business Analysis, Integration, Value Creation, the deck and
 * record pages. Closes the gap listed as a known limitation in milestone 6.
 */
const docs = path.join(process.cwd(), "test-data/project-atlas/synthetic-documents");
let users: Awaited<ReturnType<typeof resetDatabase>>;
let acquisitionId: string;
const documentIds = new Map<string, string>();

beforeEach(async () => {
  users = await resetDatabase();
  acquisitionId = (await createAcquisition(users.im.id, { codeName: "Project Atlas", sector: "HR & Payroll Software", country: "GB", currency: "GBP" })).id;
  for (const file of ["05-investment-thesis.docx", "06-dd-findings-notes.docx", "07-draft-spa-extract.docx"]) {
    const { version } = await uploadDocument(users.im.id, acquisitionId, { title: file, fileName: file, data: new Uint8Array(readFileSync(path.join(docs, file))) });
    documentIds.set(file, version.documentId);
    if (file.startsWith("07")) await proposeObligations(users.im.id, acquisitionId, version.id);
  }
  await proposeFromAllDocuments(users.im.id, acquisitionId);
  await addMember(users.im.id, acquisitionId, users.lead.id, "FUNCTIONAL_LEAD");
  // The thesis is shared with the whole team; DD notes and the SPA stay controlled (the default).
  await setDocumentConfidentiality(users.im.id, acquisitionId, documentIds.get("05-investment-thesis.docx")!, "SHARED");
}, 120_000);

afterAll(async () => {
  await db.$disconnect();
});

async function leadSees() {
  const [a, obligations, growth, deck] = await Promise.all([
    getAssessment(users.lead.id, acquisitionId),
    getObligations(users.lead.id, acquisitionId),
    getGrowth(users.lead.id, acquisitionId),
    getDeckPreview(users.lead.id, acquisitionId),
  ]);
  return { thesis: a.thesis.length, findings: a.findings.length, risks: a.risks.length, maturity: a.maturity.filter((m) => m.approved || m.proposals.length).length, obligations: obligations.length, documentsToCite: growth.documents.length, deckText: JSON.stringify(deck) };
}

describe("records follow document levels and stage (security pack)", () => {
  it("before SPA signing a functional lead sees the shared thesis but no controlled findings, risks, maturity or obligations", async () => {
    const im = await getAssessment(users.im.id, acquisitionId);
    expect(im.risks.length).toBeGreaterThan(0);
    const seen = await leadSees();
    expect(seen).toMatchObject({ thesis: im.thesis.length, findings: 0, risks: 0, maturity: 0, obligations: 0 });
    expect(seen.deckText).not.toContain(im.risks[0].title);

    const risk = im.risks[0];
    await expect(getDiscussion(users.lead.id, acquisitionId, "risk", risk.id)).rejects.toThrow();
  });

  it("after SPA signing the lead sees controlled records, but never ones citing a restricted document", async () => {
    await recordStage(users.im.id, acquisitionId, { stage: "SPA_SIGNED", occurredOn: new Date("2027-01-10"), note: "" });
    const im = await getAssessment(users.im.id, acquisitionId);
    let seen = await leadSees();
    expect(seen).toMatchObject({ findings: im.findings.length, risks: im.risks.length, obligations: (await getObligations(users.im.id, acquisitionId)).length });

    await setDocumentConfidentiality(users.im.id, acquisitionId, documentIds.get("06-dd-findings-notes.docx")!, "RESTRICTED");
    seen = await leadSees();
    expect(seen.findings).toBe(0);
    expect(seen.risks).toBe(0);
    expect(seen.obligations).toBeGreaterThan(0); // the SPA is still controlled, which the lead may now see
    expect(seen.deckText).not.toContain(im.risks[0].title);
    // The Integration Manager still sees everything.
    expect((await getAssessment(users.im.id, acquisitionId)).risks).toHaveLength(im.risks.length);
  });
});
