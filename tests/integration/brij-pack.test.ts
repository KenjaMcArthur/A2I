import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { createAcquisition } from "@/modules/acquisitions/service";
import { impactsOf, scoreRisk } from "@/modules/assessment/scoring";
import { proposeFromAllDocuments } from "@/modules/assessment/proposals";
import { uploadDocument } from "@/modules/documents/service";
import { runExtraction } from "@/modules/knowledge-base/extraction";
import { getFinancials } from "@/modules/knowledge-base/financials";
import { getProfile } from "@/modules/knowledge-base/profile";
import { proposeObligations } from "@/modules/planning/obligations";
import { resetDatabase } from "../support/fixtures";

/** Loads the whole synthetic Project Brij pack the way a person would, then compares it with the answer keys. */
const dir = path.join(process.cwd(), "test-data/project-brij");
const files = readdirSync(path.join(dir, "synthetic-documents")).sort();
const key = (name: string) => JSON.parse(readFileSync(path.join(dir, "expected-results", name), "utf8"));
const keyFor = (file: string, kind: string) => {
  const name = file.replace(/\.\w+$/, `.${kind}.json`);
  return existsSync(path.join(dir, "expected-results", name)) ? key(name) : null;
};

let userId: string;
let acquisitionId: string;
const versions = new Map<string, string>();

beforeAll(async () => {
  userId = (await resetDatabase()).im.id;
  acquisitionId = (await createAcquisition(userId, { codeName: "Project Brij Test", sector: "Retail Software - food and beverages", country: "GB", currency: "GBP" })).id;
  for (const file of files) {
    const data = new Uint8Array(readFileSync(path.join(dir, "synthetic-documents", file)));
    versions.set(file, (await uploadDocument(userId, acquisitionId, { title: file, fileName: file, data })).version.id);
  }
}, 120_000);

afterAll(async () => {
  await db.$disconnect();
});

describe("Project Brij pack", () => {
  it("has twenty documents that all upload", () => {
    expect(files).toHaveLength(20);
    expect(versions.size).toBe(20);
  });

  it("extracts every expected fact with a verified quote and approves none", async () => {
    for (const file of files) {
      const expected = keyFor(file, "facts");
      if (!expected) continue;
      const result = await runExtraction(userId, acquisitionId, versions.get(file)!);
      expect(result, file).toMatchObject({ created: expected.facts.length, unverified: 0, dropped: 0 });
    }
    expect(await db.fact.count({ where: { acquisitionId, status: "APPROVED" } })).toBe(0);
    // Workbook 06: every quote is a row of the workbook, and every check it can make on its own agrees.
    const statements = await db.extractionRun.findFirstOrThrow({ where: { acquisitionId, promptVersion: "fin-statements.v1" } });
    const mine = await db.fact.findMany({ where: { extractionRunId: statements.id } });
    for (const e of keyFor("06-balance-sheet-and-cash-flow.xlsx", "facts").facts) {
      expect(Number(mine.find((f) => f.fieldKey === e.field && f.period === e.period)?.valueNumber), `${e.field} ${e.period}`).toBe(e.value);
    }
    expect(JSON.stringify(statements.aiNotedGaps)).not.toMatch(/DOES NOT|not recognised|missing/);
    const revenue = await db.fact.findMany({ where: { acquisitionId, fieldKey: "revenue", period: "FY2026" } });
    expect(revenue.map((f) => Number(f.valueNumber))).toEqual([8_200_000]);
  });

  it("before the financial pack is read, the sellers' memorandum leaves seven required fields missing", async () => {
    const other = await createAcquisition(userId, { codeName: "Project Brij IM only", sector: "Retail Software", country: "GB", currency: "GBP" });
    const file = "02-information-memorandum.pdf";
    const { version } = await uploadDocument(userId, other.id, { title: file, fileName: file, data: new Uint8Array(readFileSync(path.join(dir, "synthetic-documents", file))) });
    await runExtraction(userId, other.id, version.id);
    const profile = await getProfile(userId, other.id);
    expect(profile.missing.map((f) => f.key).sort()).toEqual([...key("conflicts-and-gaps.json").missingFromInformationMemorandumAlone].sort());
  });

  it("reads the financial pack by code and flags exactly the planted conflicts", async () => {
    const result = await runExtraction(userId, acquisitionId, versions.get("05-three-year-financial-pack.xlsx")!);
    expect(result).toMatchObject({ created: 23, unverified: 0 });
    const run = await db.extractionRun.findUniqueOrThrow({ where: { id: result.runId } });
    expect(JSON.stringify(run.aiNotedGaps)).not.toMatch(/DOES NOT|NO, review/);

    const facts = await db.fact.findMany({ where: { acquisitionId, extractionRunId: result.runId } });
    const value = (field: string, period: string | null) => Number(facts.find((f) => f.fieldKey === field && f.period === period)?.valueNumber);
    expect([value("revenue_growth_pct", "FY2025"), value("revenue_growth_pct", "FY2026")]).toEqual([8.4, 9.6]);
    expect([value("grr_pct", "FY2026"), value("nrr_pct", "FY2026"), value("logo_churn_pct", "FY2026"), value("top5_customer_concentration_pct", "30 June 2026"), value("customer_count", null)]).toEqual([89, 101, 7.3, 21.3, 640]);

    const audited = (period: string) => facts.find((f) => f.fieldKey === "revenue" && f.period === period)?.sourceType;
    expect([audited("FY2024"), audited("FY2025"), audited("FY2026")]).toEqual(["AUDITED", "AUDITED", "MANAGEMENT"]);

    const { reportedCheck } = await getFinancials(userId, acquisitionId);
    expect(reportedCheck.map((c) => [c.topic, c.ok])).toEqual([["FY2025 EBITDA", true], ["FY2026 EBITDA", true]]);

    const profile = await getProfile(userId, acquisitionId);
    expect(profile.missing).toEqual([]);
    expect(profile.conflicts.map((f) => f.key).sort()).toEqual(key("conflicts-and-gaps.json").conflicts.map((c: { field: string }) => c.field).sort());
  });

  it("declines the three workbooks whose layout it doesn't know", async () => {
    for (const file of files.filter((f) => f.endsWith(".xlsx") && !/^0[56]/.test(f))) {
      await expect(runExtraction(userId, acquisitionId, versions.get(file)!), file).rejects.toThrow("financial data template");
    }
  });

  it("proposes every expected thesis item, finding, risk and maturity rating", async () => {
    const { done } = await proposeFromAllDocuments(userId, acquisitionId);
    const keys = files.map((f) => keyFor(f, "assessment")).filter(Boolean);
    expect(done.sort()).toEqual(keys.map((k) => k.document).sort());
    const total = (pick: (k: (typeof keys)[number]) => number) => keys.reduce((n, k) => n + pick(k), 0);
    expect(await db.thesisItem.count({ where: { acquisitionId } })).toBe(total((k) => k.thesisItems));
    expect(await db.finding.count({ where: { acquisitionId } })).toBe(total((k) => k.findings));
    expect(await db.maturityAssessment.count({ where: { acquisitionId } })).toBe(total((k) => Object.keys(k.maturity).length));

    const risks = await db.risk.findMany({ where: { acquisitionId } });
    const expected = keys.flatMap((k) => k.risks);
    expect(risks).toHaveLength(expected.length);
    for (const e of expected) {
      const r = risks.find((x) => x.title === e.title)!;
      expect(r.findingId, e.title).not.toBeNull();
      expect(scoreRisk({ likelihood: r.likelihood, urgency: r.urgency, impacts: impactsOf(r) }), e.title).toMatchObject({ score: e.score, band: e.band, escalate: e.escalate });
    }
  });

  it("proposes every expected obligation, and every quote in the pack is verified", async () => {
    const file = "04-draft-share-purchase-agreement.docx";
    await proposeObligations(userId, acquisitionId, versions.get(file)!);
    const rows = await db.obligation.findMany({ where: { acquisitionId } });
    const simple = (x: { title: string; kind: string; dueDay: number | null; discretionary: boolean }) => ({ title: x.title, kind: x.kind, dueDay: x.dueDay, discretionary: x.discretionary });
    const byTitle = (a: { title: string }, b: { title: string }) => a.title.localeCompare(b.title);
    expect(rows.map(simple).sort(byTitle)).toEqual(keyFor(file, "obligations").obligations.map(simple).sort(byTitle));
    expect(await db.citation.count({ where: { quoteVerified: false } })).toBe(0);
    expect(await db.evidence.count({ where: { quoteVerified: false } })).toBe(0);
  });
});
