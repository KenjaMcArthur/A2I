import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { db } from "@/lib/db";
import { createAcquisition } from "@/modules/acquisitions/service";
import { uploadDocument } from "@/modules/documents/service";
import { runExtraction } from "@/modules/knowledge-base/extraction";
import { approveFact } from "@/modules/knowledge-base/review";
import { getProfile } from "@/modules/knowledge-base/profile";
import { resetDatabase } from "../support/fixtures";

const dir = path.join(process.cwd(), "test-data/project-atlas");
const pack = () => new Uint8Array(readFileSync(path.join(dir, "synthetic-documents/03-financial-pack.xlsx")));
const im = () => new Uint8Array(readFileSync(path.join(dir, "synthetic-documents/02-information-memorandum.pdf")));
const expected = JSON.parse(readFileSync(path.join(dir, "expected-results/03-financial-pack.json"), "utf8"));

let users: Awaited<ReturnType<typeof resetDatabase>>;
let acquisitionId: string;

beforeEach(async () => {
  users = await resetDatabase();
  acquisitionId = (await createAcquisition(users.im.id, { codeName: "Project Atlas", sector: "HR & Payroll Software", country: "GB", currency: "GBP" })).id;
});

afterAll(async () => {
  await db.$disconnect();
});

async function importPack() {
  const { version } = await uploadDocument(users.im.id, acquisitionId, { title: "Financial pack", fileName: "03-financial-pack.xlsx", data: pack() });
  const result = await runExtraction(users.im.id, acquisitionId, version.id);
  return { version, result };
}

describe("Excel financial pack (read by code, no AI)", () => {
  it("stores one chunk per row with its cell range", async () => {
    const { version } = await importPack();
    const total = await db.documentChunk.findFirstOrThrow({ where: { versionId: version.id, locator: "P&L!A10:D10" } });
    expect(total.text).toBe("revenue | Total revenue | 4680000 | 5200000");
  });

  it("proposes every stated and calculated figure in the answer key, all with verified evidence", async () => {
    const { result } = await importPack();
    expect(result.unverified).toBe(0);
    const facts = await db.fact.findMany({ where: { acquisitionId }, include: { evidence: { include: { chunk: true } } } });
    expect(facts.every((f) => f.status === "PROPOSED")).toBe(true);

    for (const e of expected.stated) {
      const f = facts.find((x) => x.fieldKey === e.field && x.period === e.period);
      expect(f, `${e.field} ${e.period}`).toBeDefined();
      expect(Number(f!.valueNumber)).toBe(e.value);
      expect(f!.sourceType).toBe("MANAGEMENT");
      expect(f!.evidence[0].chunk.locator).toBe(e.row);
    }
    for (const e of expected.calculated) {
      const f = facts.find((x) => x.fieldKey === e.field && x.period === e.period);
      expect(f, `${e.field} ${e.period}`).toBeDefined();
      expect(Number(f!.valueNumber)).toBe(e.value);
      expect(f!.sourceType).toBe("CALCULATED");
      expect(f!.calculation).toMatchObject({ engine: "finance-engine.v1" });
    }
    expect(facts).toHaveLength(expected.stated.length + expected.calculated.length + 0);

    const run = await db.extractionRun.findUniqueOrThrow({ where: { id: result.runId } });
    expect(run).toMatchObject({ provider: "spreadsheet-template", promptVersion: "fin-template.v1", inputTokens: null, estimatedCostUsd: null });
    expect(JSON.stringify(run.aiNotedGaps)).not.toContain("DOES NOT");
  });

  it("together with the IM, closes the IM's gaps and flags rounding conflicts for a person to resolve", async () => {
    const { version: imVersion } = await uploadDocument(users.im.id, acquisitionId, { title: "IM", fileName: "im.pdf", data: im() });
    await runExtraction(users.im.id, acquisitionId, imVersion.id);
    await importPack();

    const profile = await getProfile(users.im.id, acquisitionId);
    expect(profile.missing.map((f) => f.key)).toEqual(expected.afterImAndPackMissingRequiredFields);
    expect(profile.conflicts.map((f) => f.key).sort()).toEqual(expected.afterImAndPackConflicts.map((c: { field: string }) => c.field).sort());
  });

  it("a calculated fact is approved like any other, by a person", async () => {
    await importPack();
    const grr = await db.fact.findFirstOrThrow({ where: { acquisitionId, fieldKey: "grr_pct" } });
    await approveFact(users.im.id, acquisitionId, grr.id);
    const profile = await getProfile(users.im.id, acquisitionId);
    expect(profile.fields.find((f) => f.field.key === "grr_pct")!.approved).toHaveLength(1);
  });

  it("reports a P&L that doesn't add up instead of silently accepting it", async () => {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(pack()) as unknown as ArrayBuffer);
    wb.getWorksheet("P&L")!.getCell("D10").value = 5_300_000; // total revenue no longer equals its lines
    const broken = new Uint8Array(await wb.xlsx.writeBuffer());
    const { version } = await uploadDocument(users.im.id, acquisitionId, { title: "Broken pack", fileName: "broken.xlsx", data: broken });
    const { runId } = await runExtraction(users.im.id, acquisitionId, version.id);
    const run = await db.extractionRun.findUniqueOrThrow({ where: { id: runId } });
    expect(JSON.stringify(run.aiNotedGaps)).toContain("FY2025 check");
    expect(JSON.stringify(run.aiNotedGaps)).toContain("DOES NOT add up");
  });

  it("refuses a workbook that isn't in the template, with a clear message", async () => {
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet("Sheet1").addRow(["Revenue", 1000]);
    const other = new Uint8Array(await wb.xlsx.writeBuffer());
    const { version } = await uploadDocument(users.im.id, acquisitionId, { title: "Other", fileName: "other.xlsx", data: other });
    await expect(runExtraction(users.im.id, acquisitionId, version.id)).rejects.toThrow("financial data template");
    expect((await db.extractionRun.findFirstOrThrow({ where: { versionId: version.id } })).status).toBe("FAILED");
  });

  it("rejects a renamed non-Excel file", async () => {
    await expect(
      uploadDocument(users.im.id, acquisitionId, { title: "Fake", fileName: "fake.xlsx", data: new TextEncoder().encode("not a workbook") }),
    ).rejects.toThrow("Only PDF, Word");
  });
});

describe("Word document (management Q&A, recorded AI answer)", () => {
  it("is split into sections and, with the IM and financial pack, leaves no required field missing", async () => {
    const qa = await uploadDocument(users.im.id, acquisitionId, {
      title: "Management Q&A",
      fileName: "04-management-qa.docx",
      data: new Uint8Array(readFileSync(path.join(dir, "synthetic-documents/04-management-qa.docx"))),
    });
    const sections = await db.documentChunk.findMany({ where: { versionId: qa.version.id }, orderBy: { index: "asc" } });
    expect(sections.map((s) => s.locator)).toEqual([
      "Section 1: Opening text",
      "Section 2: 1. Headcount",
      "Section 3: 2. Information security",
      "Section 4: 3. Customer concentration",
    ]);
    const result = await runExtraction(users.im.id, acquisitionId, qa.version.id);
    expect(result).toMatchObject({ created: 2, unverified: 0, dropped: 0 });

    const { version: imVersion } = await uploadDocument(users.im.id, acquisitionId, { title: "IM", fileName: "im.pdf", data: im() });
    await runExtraction(users.im.id, acquisitionId, imVersion.id);
    await importPack();
    const profile = await getProfile(users.im.id, acquisitionId);
    expect(profile.missing).toEqual([]);
  });
});
