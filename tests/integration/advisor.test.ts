import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { FixtureProvider } from "@/ai/fixture";
import { createAcquisition } from "@/modules/acquisitions/service";
import { uploadDocument } from "@/modules/documents/service";
import { proposeAssessment } from "@/modules/assessment/proposals";
import { approveFinding, approveRisk, approveThesisItem } from "@/modules/assessment/review";
import { ask, AskError } from "@/modules/advisor/ask";
import { buildCorpus } from "@/modules/advisor/corpus";
import { AccessDeniedError } from "@/security/access";
import { resetDatabase } from "../support/fixtures";

const docs = path.join(process.cwd(), "test-data/project-atlas/synthetic-documents");
const ai = new FixtureProvider();
let users: Awaited<ReturnType<typeof resetDatabase>>;
let acquisitionId: string;
let viewerId: string;

beforeEach(async () => {
  users = await resetDatabase();
  acquisitionId = (await createAcquisition(users.im.id, { codeName: "Project Atlas", sector: "HR & Payroll Software", country: "GB", currency: "GBP" })).id;
  const viewer = await db.user.create({ data: { organisationId: users.org.id, name: "Test viewer", email: "viewer@test.example" } });
  viewerId = viewer.id;
  await db.acquisitionMember.create({ data: { acquisitionId, userId: viewerId, role: "VIEWER" } });
  for (const [title, file] of [["Investment thesis", "05-investment-thesis.docx"], ["DD notes", "06-dd-findings-notes.docx"]]) {
    const { version } = await uploadDocument(users.im.id, acquisitionId, { title, fileName: file, data: new Uint8Array(readFileSync(path.join(docs, file))) });
    await proposeAssessment(users.im.id, acquisitionId, version.id, ai);
  }
});

afterAll(async () => {
  await db.$disconnect();
});

async function approveAll() {
  for (const r of await db.risk.findMany({ where: { acquisitionId } })) await approveRisk(users.im.id, acquisitionId, r.id);
  for (const f of await db.finding.findMany({ where: { acquisitionId } })) await approveFinding(users.im.id, acquisitionId, f.id);
  for (const t of await db.thesisItem.findMany({ where: { acquisitionId } })) await approveThesisItem(users.im.id, acquisitionId, t.id);
}

async function rowCounts() {
  const [a, b, c, d, e] = await Promise.all([db.auditEvent.count(), db.risk.count(), db.fact.count(), db.extractionRun.count(), db.finding.count()]);
  return [a, b, c, d, e];
}

describe("Ask A2IK (read-only, evidence search plus recorded answers)", () => {
  it("uses only approved records: proposals are never in the corpus", async () => {
    const corpus = await buildCorpus(users.im.id, acquisitionId);
    expect(corpus.filter((i) => i.kind !== "passage")).toEqual([]);
    await approveAll();
    const after = await buildCorpus(users.im.id, acquisitionId);
    expect(after.filter((i) => i.kind === "risk")).toHaveLength(8);
  });

  it("replays the recorded answer for a suggested question once every source it cites is approved", async () => {
    await approveAll();
    const r = await ask(users.im.id, acquisitionId, "What are the biggest risks?", ai);
    expect(r.mode).toBe("recorded-answer");
    expect(r.paragraphs[0].sources.map((s) => s.key)).toEqual([
      "risk:Loss of key customer relationships if the CEO steps back",
      "risk:Founder transition shorter than the thesis assumes",
    ]);
    expect(r.paragraphs[0].sources[0].title).toBe("Risk, high 20: Loss of key customer relationships if the CEO steps back");
  });

  it("falls back to evidence search, and says why, when a cited record isn't approved", async () => {
    const r = await ask(users.im.id, acquisitionId, "What are the biggest risks?", ai);
    expect(r.mode).toBe("search");
    expect(r.paragraphs).toEqual([]);
    expect(r.note).toContain("aren't approved yet");
  });

  it("answers other questions with evidence search over approved records and permitted passages", async () => {
    await approveAll();
    const r = await ask(users.im.id, acquisitionId, "penetration test findings", ai);
    expect(r.mode).toBe("search");
    expect(r.hits[0].key).toBe("finding:Legacy product outside ISO 27001 scope, with open high-severity test findings");
    expect(r.hits.some((h) => h.kind === "passage" && h.title === "DD notes, Section 4: 3. Cybersecurity and data protection")).toBe(true);
  });

  it("filters by role and confidentiality before anything is used", async () => {
    await approveAll();
    // Viewers see shared information only: no risks or findings, and no controlled documents.
    const viewer = await buildCorpus(viewerId, acquisitionId);
    expect(viewer).toEqual([]);
    const r = await ask(viewerId, acquisitionId, "What are the biggest risks?", ai);
    expect([r.mode, r.hits]).toEqual(["search", []]);

    // A functional lead sees controlled information only from SPA signing (stage permissions, FR-27).
    await db.acquisitionMember.create({ data: { acquisitionId, userId: users.pd.id, role: "FUNCTIONAL_LEAD" } });
    expect((await buildCorpus(users.pd.id, acquisitionId)).some((i) => i.kind === "risk")).toBe(false);
    await db.acquisition.update({ where: { id: acquisitionId }, data: { stage: "SPA_SIGNED" } });
    expect((await buildCorpus(users.pd.id, acquisitionId)).some((i) => i.kind === "risk")).toBe(true);

    // A restricted document disappears for a functional lead, along with every record that cites it.
    await db.document.updateMany({ where: { acquisitionId, title: "DD notes" }, data: { confidentiality: "RESTRICTED" } });
    const lead = await buildCorpus(users.pd.id, acquisitionId);
    expect(lead.some((i) => i.kind === "risk" || i.source.includes("DD notes"))).toBe(false);
  });

  it("never writes to the database", async () => {
    await approveAll();
    const before = await rowCounts();
    await ask(users.im.id, acquisitionId, "What are the biggest risks?", ai);
    await ask(users.im.id, acquisitionId, "customer churn", ai);
    expect(await rowCounts()).toEqual(before);
  });

  it("refuses outsiders with the same answer as a missing acquisition, and rejects empty or long questions", async () => {
    await expect(ask(users.outsider.id, acquisitionId, "risks", ai)).rejects.toBeInstanceOf(AccessDeniedError);
    await expect(ask(users.im.id, acquisitionId, "   ", ai)).rejects.toBeInstanceOf(AskError);
    await expect(ask(users.im.id, acquisitionId, "x".repeat(501), ai)).rejects.toBeInstanceOf(AskError);
  });
});
