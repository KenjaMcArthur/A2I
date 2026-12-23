import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import JSZip from "jszip";
import { db } from "@/lib/db";
import { AccessDeniedError } from "@/security/access";
import { createAcquisition } from "@/modules/acquisitions/service";
import { uploadDocument } from "@/modules/documents/service";
import { runExtraction } from "@/modules/knowledge-base/extraction";
import { approveFact } from "@/modules/knowledge-base/review";
import { DRAFT } from "@/modules/presentation/deck-data";
import { exportDeck, getDeckPreview } from "@/modules/presentation/service";
import { resetDatabase } from "../support/fixtures";

const docs = path.join(process.cwd(), "test-data/project-atlas/synthetic-documents");
let users: Awaited<ReturnType<typeof resetDatabase>>;
let acquisitionId: string;

beforeEach(async () => {
  users = await resetDatabase();
  acquisitionId = (await createAcquisition(users.im.id, { codeName: "Project Atlas", sector: "HR & Payroll Software", country: "GB", currency: "GBP" })).id;
  for (const [title, file] of [["Information Memorandum", "02-information-memorandum.pdf"], ["Financial pack", "03-financial-pack.xlsx"]]) {
    const { version } = await uploadDocument(users.im.id, acquisitionId, { title, fileName: file, data: new Uint8Array(readFileSync(path.join(docs, file))) });
    await runExtraction(users.im.id, acquisitionId, version.id);
  }
});

afterAll(async () => {
  await db.$disconnect();
});

/** Approve the proposed facts for these fields (from the financial pack where both documents have one). */
async function approve(fieldKeys: string[]) {
  const facts = await db.fact.findMany({
    where: { acquisitionId, status: "PROPOSED", fieldKey: { in: fieldKeys } },
    include: { evidence: { include: { chunk: { include: { version: true } } } } },
    orderBy: { createdAt: "asc" },
  });
  const done = new Set<string>();
  // Prefer the spreadsheet figure (exact) over the IM's rounded one.
  for (const f of facts.sort((a, b) => Number(b.evidence[0].chunk.version.fileName.endsWith(".xlsx")) - Number(a.evidence[0].chunk.version.fileName.endsWith(".xlsx")))) {
    const slot = `${f.fieldKey}|${f.period ?? ""}`;
    if (done.has(slot)) continue;
    await approveFact(users.im.id, acquisitionId, f.id);
    done.add(slot);
  }
}

async function slideXml(file: Buffer) {
  const zip = await JSZip.loadAsync(file);
  const names = Object.keys(zip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n));
  names.sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0])); // slide10 after slide9, not after slide1
  return Promise.all(names.map((n) => zip.files[n].async("string")));
}

describe("executive deck (slides 2, 5, 6 from the company profile)", () => {
  it("with nothing approved, every slide is draft and shows no figures", async () => {
    const slides = await getDeckPreview(users.im.id, acquisitionId);
    expect(slides.map((s) => s.number)).toEqual(Array.from({ length: 27 }, (_, i) => i + 1)); // the full PRD deck
    expect(slides.every((s) => s.isDraft)).toBe(true);
    expect(slides.find((s) => s.number === 2)!.title).toBe("Company overview");
    // Slide 27 lists open records (critical DD questions, Day 1 items) by status, not figures, so it is left out here.
    const shown = slides.filter((s) => s.number !== 27).flatMap((s) => [...s.values.map((v) => v.display), ...(s.table?.rows.filter((r) => r.approved).flatMap((r) => r.cells) ?? [])]);
    expect(shown.filter((d) => d !== DRAFT && d !== "n/a")).toEqual([]);
  });

  it("uses approved facts only, with conclusion titles once their figures are approved", async () => {
    await approve(["revenue", "revenue_growth_pct", "gross_profit", "ebitda", "ebitda_margin_pct"]);
    const slides = await getDeckPreview(users.im.id, acquisitionId);
    const [overview, finance, commercial] = [2, 5, 6].map((n) => slides.find((s) => s.number === n)!);

    expect(finance.isDraft).toBe(false);
    expect(finance.periods).toEqual(["FY2024", "FY2025"]);
    expect(finance.title).toBe("Revenue grew 11.1% to £5,200,000, with an EBITDA margin of 18%");
    const revenue = finance.values.filter((v) => v.fieldKey === "revenue").map((v) => v.display);
    expect(revenue).toEqual(["£4,680,000", "£5,200,000"]);
    expect(finance.values.find((v) => v.fieldKey === "revenue" && v.period === "FY2025")!.sources[0]).toBe("Financial pack, P&L!A10:D10");

    expect(overview.isDraft).toBe(true); // nothing approved for it yet
    expect(commercial.title).toBe("Commercial performance");
  });

  it("exports an editable PowerPoint with values, draft markers, sources in notes, and an audit event", async () => {
    await approve(["revenue", "gross_profit", "ebitda", "ebitda_margin_pct", "revenue_growth_pct", "grr_pct", "nrr_pct"]);
    const { file, fileName } = await exportDeck(users.im.id, acquisitionId);
    expect(fileName).toBe("Project-Atlas-executive-deck.pptx");

    const xml = await slideXml(file); // files are in slide order: 1 to 27
    expect(xml).toHaveLength(27);
    const [, s2, , , s5, s6] = xml;
    expect(s2).toContain(DRAFT);
    expect(s5).toContain("£5,200,000");
    expect(s5).toContain("<c:chart"); // a native chart reference (editable in PowerPoint)
    expect(s6).toContain("92%");
    expect(s6).toContain(DRAFT); // recurring revenue % etc. not approved yet
    expect(s5).not.toContain("9,800,000");

    const zip = await JSZip.loadAsync(file);
    const notes = await zip.files[Object.keys(zip.files).find((n) => /notesSlide5\.xml$/.test(n))!].async("string");
    expect(notes).toContain("P&amp;L!A10:D10");

    expect(await db.auditEvent.count({ where: { acquisitionId, action: "deck.exported" } })).toBe(1);
  });

  it("is not available to non-members", async () => {
    await expect(exportDeck(users.outsider.id, acquisitionId)).rejects.toThrow(AccessDeniedError);
  });
});
