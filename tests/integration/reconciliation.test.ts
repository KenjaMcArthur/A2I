import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { db } from "@/lib/db";
import { createAcquisition } from "@/modules/acquisitions/service";
import { approveEnvelope, envelopeApprovalStatus } from "@/modules/growth/economics";
import { createOpportunity, decideOpportunity, setOverlapDecision, type OpportunityInput } from "@/modules/growth/opportunities";
import { getGrowth } from "@/modules/growth/queries";
import type { CaseInputs } from "@/modules/finance";
import { addActivity, generateActivities } from "@/modules/planning/plan";
import { changeCompletionDate } from "@/modules/planning/stages";
import { parsePdfPages } from "@/modules/documents/parse";
import { approveDeckVersion, exportDeck, exportPdf, exportWorkbook, getStudio } from "@/modules/presentation/service";
import { setSlidesIncluded } from "@/modules/presentation/slide-edits";
import { resetDatabase } from "../support/fixtures";

/**
 * Reconciliation (milestone 8): the money on the deck, in the Excel export and in the approved investment envelope
 * is the same money, worked out once by code; and any change after approval is caught and sends the totals back
 * to draft.
 */
const key = JSON.parse(readFileSync(path.join(process.cwd(), "test-data/project-atlas/expected-results/08-growth-workshop-notes.json"), "utf8"));
const gbp = (n: number) => `£${n.toLocaleString("en-GB")}`;
let users: Awaited<ReturnType<typeof resetDatabase>>;
let acquisitionId: string;

function input(i: number, thesisItemId: string): OpportunityInput {
  const o = key.opportunities[i];
  const withBasis = (c: CaseInputs) => ({ ...c, basis: "MANAGEMENT_ESTIMATE" as const, assumptions: "From the management workshop" });
  return {
    typeKey: o.typeKey, title: o.title, description: "From the workshop", workstream: "WS10", benefitType: o.benefitType, benefitTarget: o.target,
    successMeasure: "Measured monthly", thesisItemId, findingId: null,
    valueScore: 4, effortScore: 2, speedScore: 3, riskScore: 2, alignmentScore: 5,
    cases: { DOWNSIDE: withBasis(o.cases.DOWNSIDE), BASE: withBasis(o.cases.BASE), UPSIDE: withBasis(o.cases.UPSIDE) },
  };
}

beforeAll(async () => {
  users = await resetDatabase();
  acquisitionId = (await createAcquisition(users.im.id, { codeName: "Project Atlas", sector: "HR & Payroll Software", country: "GB", currency: "GBP" })).id;
  await db.acquisitionMember.create({ data: { acquisitionId, userId: users.pd.id, role: "PORTFOLIO_DIRECTOR" } });
  const thesisId = (await db.thesisItem.create({ data: { acquisitionId, kind: "OBJECTIVE", title: "Grow revenue from existing customers", detail: "d", status: "APPROVED" } })).id;
  for (const [fieldKey, value] of [["revenue", 5_200_000], ["gross_profit", 3_796_000]] as const) {
    await db.fact.create({ data: { acquisitionId, fieldKey, valueText: String(value), valueNumber: value, unit: "GBP", period: "FY2025", status: "APPROVED" } });
  }
  await changeCompletionDate(users.im.id, acquisitionId, new Date("2027-03-31"), "Expected");
  await generateActivities(users.im.id, acquisitionId);
  const ids = [];
  for (const i of [1, 2, 3]) {
    const o = await createOpportunity(users.im.id, acquisitionId, input(i, thesisId));
    await decideOpportunity(users.pd.id, acquisitionId, o.id, "APPROVED");
    ids.push(o.id);
  }
  await setOverlapDecision(users.im.id, acquisitionId, ids[1], false, "Counted in pricing");
  await approveEnvelope(users.pd.id, acquisitionId, "Within the deal model");
  // Export only the two money slides: 19 (plan budget) and 24 (investment envelope).
  await setSlidesIncluded(users.im.id, acquisitionId, Array.from({ length: 27 }, (_, i) => i + 1).filter((n) => n !== 19 && n !== 24), false);
}, 60_000);

afterAll(async () => {
  await db.$disconnect();
});

async function exported() {
  const zip = await JSZip.loadAsync((await exportDeck(users.im.id, acquisitionId)).file);
  const deck = [await zip.files["ppt/slides/slide1.xml"].async("string"), await zip.files["ppt/slides/slide2.xml"].async("string")];
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await exportWorkbook(users.im.id, acquisitionId)).file as unknown as ArrayBuffer);
  const sheet = (n: number) => wb.getWorksheet(`Slide ${n}`)!.getSheetValues().flatMap((r) => (Array.isArray(r) ? r.map(String) : []));
  const [, pdf19, pdf24] = await parsePdfPages((await exportPdf(users.im.id, acquisitionId)).file);
  return { deck, excel: { 19: sheet(19), 24: sheet(24) }, pdf: { 19: pdf19, 24: pdf24 } };
}

describe("deck, Excel, PDF and envelope totals agree (milestone 8)", () => {
  it("the plan budget adds up from the activities, and the same figure is on slide 19 in the deck, Excel and PDF", async () => {
    const env = (await getGrowth(users.im.id, acquisitionId)).envelope;
    const t = env.totals!;
    const activityTotal = (await db.activity.findMany({ where: { acquisitionId, removed: false } })).reduce((s, a) => s + (a.costGbp ?? 0), 0);
    expect(t.planOneOff).toBe(activityTotal);
    expect(t.totalInvestment).toBe(t.planOneOff + t.growthOneOff + t.contingency);

    const slide19 = (await getStudio(users.im.id, acquisitionId)).slides.find((s) => s.number === 19)!;
    const workstreamRows = slide19.table!.rows.filter((r) => r.cells[0] !== "100-day plan one-off costs");
    const parse = (s: string) => Number(s.replace(/[£,]/g, ""));
    expect(workstreamRows.reduce((s, r) => s + parse(r.cells[3]), 0)).toBe(t.planOneOff);

    const { deck, excel, pdf } = await exported();
    expect(deck[0]).toContain(gbp(t.planOneOff));
    expect(excel[19]).toContain(gbp(t.planOneOff));
    expect(pdf[19]).toContain(gbp(t.planOneOff));
  });

  it("every line of the envelope on slide 24 matches the approved envelope, in the deck, Excel and PDF", async () => {
    const t = (await getGrowth(users.im.id, acquisitionId)).envelope.totals!;
    const approved = await db.envelopeApproval.findFirstOrThrow({ where: { acquisitionId } });
    expect((approved.snapshot as { totals: typeof t }).totals).toEqual(t);
    const { deck, excel, pdf } = await exported();
    for (const amount of [t.planOneOff, t.growthOneOff, t.contingency, t.totalInvestment, t.recurringCostPerYear, t.annualBenefit, t.sixMonthBenefit, t.runRateEbitda]) {
      expect(deck[1]).toContain(gbp(amount));
      expect(excel[24]).toContain(gbp(amount));
      expect(pdf[24]).toContain(gbp(amount));
    }
  });

  it("a cost change after approval is caught: the envelope, both money slides and the deck approval go back to draft", async () => {
    expect(await approveDeckVersion(users.pd.id, acquisitionId, "")).toBe("Deck version 1 approved (2 slides).");
    await addActivity(users.im.id, acquisitionId, { title: "Extra data migration support", workstream: "WS06", startDay: 10, durationDays: 10, priority: "HIGH", successCriteria: "Done", costGbp: 12_000, effortDays: 5 });

    expect((await envelopeApprovalStatus(acquisitionId))?.current).toBe(false);
    const studio = await getStudio(users.im.id, acquisitionId);
    expect(studio.slides.filter((s) => s.included).every((s) => s.isDraft)).toBe(true);
    expect(studio.approval).toMatchObject({ version: 1, current: false });
    await expect(approveDeckVersion(users.pd.id, acquisitionId, "")).rejects.toThrow(/still draft/);
    const { deck } = await exported();
    expect(deck[0]).toContain("Not an approved version");
  });
});
