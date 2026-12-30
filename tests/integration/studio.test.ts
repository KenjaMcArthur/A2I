import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { db } from "@/lib/db";
import { AccessDeniedError } from "@/security/access";
import { createAcquisition } from "@/modules/acquisitions/service";
import { uploadDocument } from "@/modules/documents/service";
import { runExtraction } from "@/modules/knowledge-base/extraction";
import { approveFact } from "@/modules/knowledge-base/review";
import { addMember } from "@/modules/team/service";
import { parsePdfPages } from "@/modules/documents/parse";
import { approveDeckVersion, exportDeck, exportForCanva, exportPdf, exportWorkbook, getStudio } from "@/modules/presentation/service";
import { setSlideTitle, setSlidesIncluded } from "@/modules/presentation/slide-edits";
import { StudioError } from "@/modules/presentation/studio-error";
import { resetDatabase } from "../support/fixtures";

const docs = path.join(process.cwd(), "test-data/project-atlas/synthetic-documents");
let users: Awaited<ReturnType<typeof resetDatabase>>;
let acquisitionId: string;
const ALL = Array.from({ length: 27 }, (_, i) => i + 1);

beforeEach(async () => {
  users = await resetDatabase();
  acquisitionId = (await createAcquisition(users.im.id, { codeName: "Project Atlas", sector: "HR & Payroll Software", country: "GB", currency: "GBP" })).id;
  await addMember(users.im.id, acquisitionId, users.pd.id, "PORTFOLIO_DIRECTOR");
  const { version } = await uploadDocument(users.im.id, acquisitionId, { title: "Financial pack", fileName: "03-financial-pack.xlsx", data: new Uint8Array(readFileSync(path.join(docs, "03-financial-pack.xlsx"))) });
  await runExtraction(users.im.id, acquisitionId, version.id);
  // Slide 5 (financial performance) becomes fully approved.
  for (const f of await db.fact.findMany({ where: { acquisitionId, status: "PROPOSED", fieldKey: { in: ["revenue", "revenue_growth_pct", "gross_profit", "ebitda", "ebitda_margin_pct"] } } })) {
    await approveFact(users.im.id, acquisitionId, f.id);
  }
});

afterAll(async () => {
  await db.$disconnect();
});

describe("Presentation Studio (milestone 7 part 2)", () => {
  it("a person's title replaces the built one, is audited, and can be reset", async () => {
    await setSlideTitle(users.im.id, acquisitionId, 5, "  Strong growth  with healthy margins ");
    let s5 = (await getStudio(users.im.id, acquisitionId)).slides.find((s) => s.number === 5)!;
    expect(s5.title).toBe("Strong growth with healthy margins");
    expect(s5.codeTitle).toMatch(/^Revenue grew/);
    expect(s5.titleEditedBy).toBe("Test im");
    expect(s5.notes![0]).toContain(`the title built from the records was: "${s5.codeTitle}"`);
    expect(await db.auditEvent.count({ where: { acquisitionId, action: "deck.title_edited" } })).toBe(1);

    await setSlideTitle(users.im.id, acquisitionId, 5, "");
    s5 = (await getStudio(users.im.id, acquisitionId)).slides.find((s) => s.number === 5)!;
    expect(s5.title).toBe(s5.codeTitle);
    expect(await db.auditEvent.count({ where: { acquisitionId, action: "deck.title_reset" } })).toBe(1);
  });

  it("only Integration Managers and Portfolio Directors change the deck; only the Portfolio Director approves", async () => {
    await addMember(users.im.id, acquisitionId, users.lead.id, "FUNCTIONAL_LEAD");
    await expect(setSlideTitle(users.lead.id, acquisitionId, 5, "Mine")).rejects.toThrow(AccessDeniedError);
    await expect(setSlidesIncluded(users.lead.id, acquisitionId, [5], false)).rejects.toThrow(AccessDeniedError);
    await expect(approveDeckVersion(users.im.id, acquisitionId, "")).rejects.toThrow(AccessDeniedError);
    await expect(getStudio(users.outsider.id, acquisitionId)).rejects.toThrow(AccessDeniedError);
    await expect(setSlideTitle(users.im.id, acquisitionId, 28, "No such slide")).rejects.toThrow(StudioError);
  });

  it("exports only the included slides, and refuses approval while an included slide is draft", async () => {
    await setSlidesIncluded(users.im.id, acquisitionId, ALL.filter((n) => n !== 5), false);
    const studio = await getStudio(users.im.id, acquisitionId);
    expect(studio.slides.filter((s) => s.included).map((s) => s.number)).toEqual([5]);
    expect(studio.warnings.at(-1)!.message).toBe("26 slides are left out of exports.");

    const { file } = await exportDeck(users.im.id, acquisitionId);
    const zip = await JSZip.loadAsync(file);
    expect(Object.keys(zip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))).toHaveLength(1);
    expect(await zip.files["ppt/slides/slide1.xml"].async("string")).toContain("Not an approved version");

    await setSlidesIncluded(users.im.id, acquisitionId, [9], true);
    await expect(approveDeckVersion(users.pd.id, acquisitionId, "")).rejects.toThrow("Slide 9 is still draft");
  });

  it("an approved version is stamped on exports until anything changes", async () => {
    await setSlidesIncluded(users.im.id, acquisitionId, ALL.filter((n) => n !== 5), false);
    expect(await approveDeckVersion(users.pd.id, acquisitionId, "For the board")).toBe("Deck version 1 approved (1 slide).");
    await expect(approveDeckVersion(users.pd.id, acquisitionId, "")).rejects.toThrow("already approved (version 1)");

    let studio = await getStudio(users.im.id, acquisitionId);
    expect(studio.approval).toMatchObject({ version: 1, current: true, note: "For the board" });
    const zip = await JSZip.loadAsync((await exportDeck(users.im.id, acquisitionId)).file);
    expect(await zip.files["ppt/slides/slide1.xml"].async("string")).toContain("Approved version 1");
    const exported = await db.auditEvent.findFirstOrThrow({ where: { acquisitionId, action: "deck.exported" } });
    expect(exported.after).toMatchObject({ approvedVersion: 1, hash: studio.hash });

    await setSlideTitle(users.im.id, acquisitionId, 5, "A new title");
    studio = await getStudio(users.im.id, acquisitionId);
    expect(studio.approval).toMatchObject({ version: 1, current: false });
    expect(await approveDeckVersion(users.pd.id, acquisitionId, "")).toBe("Deck version 2 approved (1 slide).");
    expect(await db.auditEvent.count({ where: { acquisitionId, action: "deck.approved" } })).toBe(2);
  });

  it("exports the slide tables to Excel with a contents sheet, from the same content as the deck", async () => {
    await setSlidesIncluded(users.im.id, acquisitionId, [1, 2, 3, 4], false);
    const { file, fileName } = await exportWorkbook(users.im.id, acquisitionId);
    expect(fileName).toBe("Project-Atlas-deck-tables.xlsx");
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(file as unknown as ArrayBuffer);
    expect(wb.worksheets.map((w) => w.name).slice(0, 3)).toEqual(["Contents", "Slide 5", "Slide 6"]);
    expect(wb.worksheets).toHaveLength(24);
    const s5 = wb.getWorksheet("Slide 5")!;
    const cells = s5.getSheetValues().flat().map(String);
    expect(cells).toContain("£5,200,000");
    expect(String(wb.getWorksheet("Contents")!.getCell("A2").value)).toContain("Not an approved version");
    expect(await db.auditEvent.count({ where: { acquisitionId, action: "deck.excel_exported" } })).toBe(1);
  });

  it("exports the slide tables as a PDF with the same content, audited (milestone 8)", async () => {
    await setSlidesIncluded(users.im.id, acquisitionId, ALL.filter((n) => n !== 5), false);
    const { file, fileName } = await exportPdf(users.im.id, acquisitionId);
    expect(fileName).toBe("Project-Atlas-deck-tables.pdf");
    const pages = await parsePdfPages(file);
    expect(pages).toHaveLength(2);
    expect(pages[0]).toContain("Not an approved version");
    expect(pages[1]).toContain("£5,200,000");
    expect(await db.auditEvent.count({ where: { acquisitionId, action: "deck.pdf_exported" } })).toBe(1);
    await expect(exportPdf(users.outsider.id, acquisitionId)).rejects.toThrow(AccessDeniedError);
  });

  it("goes to Canva only as an approved version, by a manager or director who confirms the data is synthetic", async () => {
    await setSlidesIncluded(users.im.id, acquisitionId, ALL.filter((n) => n !== 5), false);
    await expect(exportForCanva(users.im.id, acquisitionId, true)).rejects.toThrow("Only an approved deck can go to Canva");
    await approveDeckVersion(users.pd.id, acquisitionId, "");
    await expect(exportForCanva(users.im.id, acquisitionId, false)).rejects.toThrow("synthetic data only");
    await addMember(users.im.id, acquisitionId, users.lead.id, "VIEWER");
    await expect(exportForCanva(users.lead.id, acquisitionId, true)).rejects.toThrow(AccessDeniedError);
    await expect(exportForCanva(users.outsider.id, acquisitionId, true)).rejects.toThrow(AccessDeniedError);
    expect(await db.auditEvent.count({ where: { acquisitionId, action: "deck.canva_exported" } })).toBe(0);

    const { file, fileName } = await exportForCanva(users.im.id, acquisitionId, true);
    expect(fileName).toBe("Project-Atlas-deck-for-canva.pptx");
    const names = Object.keys((await JSZip.loadAsync(file)).files);
    expect(names.some((n) => n.includes("charts/chart"))).toBe(false);
    expect(names.filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).length).toBeGreaterThan(1); // slide 5 and its sources
    const event = await db.auditEvent.findFirstOrThrow({ where: { acquisitionId, action: "deck.canva_exported" } });
    expect(event.after).toMatchObject({ approvedVersion: 1, confirmedSynthetic: true });
  });
});
