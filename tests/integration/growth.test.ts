import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { createAcquisition } from "@/modules/acquisitions/service";
import { uploadDocument } from "@/modules/documents/service";
import { GrowthError } from "@/modules/growth/errors";
import { approveEnvelope, approvedGrossMargin, envelopeApprovalStatus, setContingency } from "@/modules/growth/economics";
import { createOpportunity, decideOpportunity, setOverlapDecision, updateOpportunity, type OpportunityInput } from "@/modules/growth/opportunities";
import { getGrowth } from "@/modules/growth/queries";
import { addRoadmapDependency, getRoadmap, getThesisCoverage, removeRoadmapDependency, setRoadmapTiming } from "@/modules/growth/roadmap";
import { getDeckPreview } from "@/modules/presentation/service";
import type { CaseInputs } from "@/modules/finance";
import { changeCompletionDate } from "@/modules/planning/stages";
import { generateActivities } from "@/modules/planning/plan";
import { AccessDeniedError } from "@/security/access";
import { resetDatabase } from "../support/fixtures";

const docs = path.join(process.cwd(), "test-data/project-atlas");
const key = JSON.parse(readFileSync(path.join(docs, "expected-results/08-growth-workshop-notes.json"), "utf8"));

let users: Awaited<ReturnType<typeof resetDatabase>>;
let acquisitionId: string;
let thesisId: string;

beforeEach(async () => {
  users = await resetDatabase();
  acquisitionId = (await createAcquisition(users.im.id, { codeName: "Project Atlas", sector: "HR & Payroll Software", country: "GB", currency: "GBP" })).id;
  await db.acquisitionMember.create({ data: { acquisitionId, userId: users.pd.id, role: "PORTFOLIO_DIRECTOR" } });
  thesisId = (await db.thesisItem.create({ data: { acquisitionId, kind: "OBJECTIVE", title: "Grow revenue from existing customers", detail: "d", status: "APPROVED" } })).id;
});

afterAll(async () => {
  await db.$disconnect();
});

/** Approved FY2025 revenue and gross profit, as milestone 2 would leave them. */
async function approveMargin() {
  for (const [fieldKey, value] of [["revenue", 5_200_000], ["gross_profit", 3_796_000]] as const) {
    await db.fact.create({ data: { acquisitionId, fieldKey, valueText: String(value), valueNumber: value, unit: "GBP", period: "FY2025", status: "APPROVED" } });
  }
}

function input(i: number, extra: Partial<OpportunityInput> = {}): OpportunityInput {
  const o = key.opportunities[i];
  const withBasis = (c: CaseInputs) => ({ ...c, basis: "MANAGEMENT_ESTIMATE" as const, assumptions: "From the management workshop" });
  return {
    typeKey: o.typeKey, title: o.title, description: "From the workshop", workstream: "WS10", benefitType: o.benefitType, benefitTarget: o.target,
    successMeasure: "Measured monthly", thesisItemId: thesisId, findingId: null,
    valueScore: 4, effortScore: 2, speedScore: 3, riskScore: 2, alignmentScore: 5,
    cases: { DOWNSIDE: withBasis(o.cases.DOWNSIDE), BASE: withBasis(o.cases.BASE), UPSIDE: withBasis(o.cases.UPSIDE) },
    ...extra,
  };
}

describe("opportunities and business cases (FR-11, FR-12)", () => {
  it("needs an approved link, ordered scenarios and a quote that is really in the document", async () => {
    await expect(createOpportunity(users.im.id, acquisitionId, input(0, { thesisItemId: null }))).rejects.toThrow(/Link the opportunity/);
    const bad = input(0);
    bad.cases.DOWNSIDE = { ...bad.cases.DOWNSIDE, annualBenefit: 999_999 };
    await expect(createOpportunity(users.im.id, acquisitionId, bad)).rejects.toThrow(/downside benefit/);

    const data = new Uint8Array(readFileSync(path.join(docs, "synthetic-documents/08-growth-workshop-notes.docx")));
    const { version } = await uploadDocument(users.im.id, acquisitionId, { title: "Growth workshop", fileName: "08-growth-workshop-notes.docx", data });
    await expect(createOpportunity(users.im.id, acquisitionId, input(0, { source: { versionId: version.id, quote: "Management expects 50% take-up" } }))).rejects.toThrow(/wasn't found/);
    const opp = await createOpportunity(users.im.id, acquisitionId, input(0, { source: { versionId: version.id, quote: key.opportunities[0].quote } }));
    expect(opp.ref).toBe("G-01");
    const view = await getGrowth(users.im.id, acquisitionId);
    expect(view.opportunities[0].citations[0]).toMatchObject({ quoteVerified: true, locator: "Section 2: 1. Sell HR modules to payroll-only customers" });
  });

  it("works out results by code only; revenue cases wait for an approved gross margin", async () => {
    await createOpportunity(users.im.id, acquisitionId, input(0));
    let view = await getGrowth(users.im.id, acquisitionId);
    expect(view.opportunities[0].cases[1].results).toBeNull(); // no approved margin yet: not guessed
    await approveMargin();
    expect((await approvedGrossMargin(acquisitionId))?.value).toBe(key.grossMarginPct);
    view = await getGrowth(users.im.id, acquisitionId);
    const base = view.opportunities[0].cases.find((c) => c.scenario === "BASE")!.results!;
    expect(base.inputs.annualBenefit).toBe(key.opportunities[0].baseResults.annualEbitdaBenefit);
    expect([base.payback.value, base.sixMonth.value]).toEqual([key.opportunities[0].baseResults.paybackMonth, key.opportunities[0].baseResults.sixMonthBenefit]);
  });

  it("only the Portfolio Director approves; a change after approval needs approval again", async () => {
    const opp = await createOpportunity(users.im.id, acquisitionId, input(3));
    await expect(decideOpportunity(users.im.id, acquisitionId, opp.id, "APPROVED")).rejects.toThrow(AccessDeniedError);
    await expect(decideOpportunity(users.pd.id, acquisitionId, opp.id, "REJECTED")).rejects.toThrow(/reason/);
    await decideOpportunity(users.pd.id, acquisitionId, opp.id, "APPROVED");
    await updateOpportunity(users.im.id, acquisitionId, opp.id, input(3, { title: "Automate the monthly reporting pack" }));
    expect((await db.opportunity.findUniqueOrThrow({ where: { id: opp.id } })).status).toBe("PROPOSED");
    expect(await db.auditEvent.count({ where: { acquisitionId, action: "opportunity.changed_after_approval" } })).toBe(1);
  });
});

/** A generated plan, an approved margin and the pricing, retention and automation opportunities, all approved. */
async function planAndOpportunities() {
  await approveMargin();
  await changeCompletionDate(users.im.id, acquisitionId, new Date("2027-03-31"), "Expected");
  await generateActivities(users.im.id, acquisitionId);
  const ids = [];
  for (const i of [1, 2, 3]) {
    const o = await createOpportunity(users.im.id, acquisitionId, input(i));
    await decideOpportunity(users.pd.id, acquisitionId, o.id, "APPROVED");
    ids.push(o.id);
  }
  return ids;
}

describe("overlaps and the investment envelope (FR-25)", () => {

  it("flags benefits claimed twice and won't approve the envelope until a person decides", async () => {
    const [pricing, retention] = await planAndOpportunities();
    const view = await getGrowth(users.pd.id, acquisitionId);
    expect(view.overlaps.map((g) => g.items.map((i) => i.title))).toEqual(key.overlaps);
    expect(view.overlaps[0].resolved).toBe(false);
    await expect(approveEnvelope(users.pd.id, acquisitionId, "")).rejects.toThrow(/Overlapping benefits/);
    await setOverlapDecision(users.im.id, acquisitionId, retention, false, "Protected revenue is already in the pricing base");
    expect((await getGrowth(users.pd.id, acquisitionId)).overlaps[0].resolved).toBe(true);
    expect(pricing).toBeTruthy();
  });

  it("totals plan and growth costs with contingency; only the Portfolio Director approves; changes need approval again", async () => {
    const [, retention, automation] = await planAndOpportunities();
    await setOverlapDecision(users.im.id, acquisitionId, retention, false, "Counted in pricing");
    await expect(setContingency(users.im.id, acquisitionId, 15)).rejects.toThrow(AccessDeniedError);
    await setContingency(users.pd.id, acquisitionId, 15);
    const view = await getGrowth(users.pd.id, acquisitionId);
    const t = view.envelope.totals!;
    const planCosts = view.envelope.activities.reduce((s, a) => s + (a.costGbp ?? 0), 0);
    expect(t.planOneOff).toBe(planCosts);
    expect(t.growthOneOff).toBe(8_000 + 20_000 + 35_000);
    expect(t.contingency).toBe(Math.round((planCosts + 63_000) * 0.15));
    // Pricing (60,000 revenue at 73%) and automation (24,000 saved) count; retention's benefit is left out.
    expect(t.annualBenefit).toBe(43_800 + 24_000);
    expect(t.recurringCostPerYear).toBe(15_000 + 6_000);

    await expect(approveEnvelope(users.im.id, acquisitionId, "")).rejects.toThrow(AccessDeniedError);
    await approveEnvelope(users.pd.id, acquisitionId, "Within the deal model");
    expect((await envelopeApprovalStatus(acquisitionId))?.current).toBe(true);
    await expect(approveEnvelope(users.pd.id, acquisitionId, "")).rejects.toThrow(GrowthError);

    await updateOpportunity(users.im.id, acquisitionId, automation, input(3, { title: "Automate reporting (revised)" }));
    expect((await envelopeApprovalStatus(acquisitionId))?.current).toBe(false);
    expect(await db.auditEvent.count({ where: { acquisitionId, action: { in: ["envelope.approved", "envelope.contingency_set"] } } })).toBe(2);
  });
});

describe("six-month roadmap, thesis coverage and slides 19 to 24 (FR-11, FR-18)", () => {
  it("places approved initiatives on Days 1 to 180 from their business case, and people can change the days", async () => {
    const [pricing, , automation] = await planAndOpportunities();
    let r = await getRoadmap(users.im.id, acquisitionId);
    const p = r.items.find((i) => i.id === pricing)!;
    expect([p.startDay, p.endDay, p.phase, p.timingSet]).toEqual([0, 29, "QUICK_WIN", false]); // 1 implementation month
    expect(r.items.find((i) => i.id === automation)!.endDay).toBe(89); // 3 months

    await setRoadmapTiming(users.im.id, acquisitionId, automation, 120, 40);
    r = await getRoadmap(users.im.id, acquisitionId);
    const a = r.items.find((i) => i.id === automation)!;
    expect([a.startDay, a.endDay, a.phase, a.timingSet]).toEqual([120, 159, "LATER", true]);
    await expect(setRoadmapTiming(users.im.id, acquisitionId, automation, 170, 20)).rejects.toThrow(/ends on Day 180/);
    await expect(setRoadmapTiming(users.outsider.id, acquisitionId, automation, 0, 10)).rejects.toThrow(AccessDeniedError);
    await setRoadmapTiming(users.im.id, acquisitionId, automation, null, null);
    expect((await getRoadmap(users.im.id, acquisitionId)).items.find((i) => i.id === automation)!.timingSet).toBe(false);
    expect(await db.auditEvent.count({ where: { acquisitionId, action: "roadmap.timing_set" } })).toBe(2);
  });

  it("links initiatives to plan activities and each other, refuses loops and flags timing conflicts", async () => {
    const [pricing, retention, automation] = await planAndOpportunities();
    // The plan activity that finishes last (the 100-day review).
    const acts = await db.activity.findMany({ where: { acquisitionId, removed: false } });
    const last = acts.sort((a, b) => b.startDay + b.durationDays - (a.startDay + a.durationDays))[0];
    // Pricing starts on Day 1, before that activity finishes: allowed, but flagged.
    const first = await addRoadmapDependency(users.im.id, acquisitionId, pricing, `activity:${last.id}`);
    expect(first.conflict).toBe(true);
    await addRoadmapDependency(users.im.id, acquisitionId, retention, `initiative:${pricing}`);
    await addRoadmapDependency(users.im.id, acquisitionId, automation, `initiative:${retention}`);
    await expect(addRoadmapDependency(users.im.id, acquisitionId, pricing, `initiative:${automation}`)).rejects.toThrow(/loop/);
    await expect(addRoadmapDependency(users.im.id, acquisitionId, pricing, `initiative:${pricing}`)).rejects.toThrow(/itself/);
    await expect(addRoadmapDependency(users.im.id, acquisitionId, retention, `initiative:${pricing}`)).rejects.toThrow(/already exists/);

    const r = await getRoadmap(users.im.id, acquisitionId);
    expect(r.items.find((i) => i.id === pricing)!.needs[0]).toMatchObject({ kind: "activity", conflict: true });
    expect(r.conflicts).toBeGreaterThanOrEqual(1);

    // Moving pricing after it clears that conflict.
    await setRoadmapTiming(users.im.id, acquisitionId, pricing, last.startDay + last.durationDays, 30);
    expect((await getRoadmap(users.im.id, acquisitionId)).items.find((i) => i.id === pricing)!.needs[0].conflict).toBe(false);
    await removeRoadmapDependency(users.im.id, acquisitionId, r.items.find((i) => i.id === pricing)!.needs[0].id);
    expect((await getRoadmap(users.im.id, acquisitionId)).items.find((i) => i.id === pricing)!.needs).toHaveLength(0);
  });

  it("shows which approved objectives a plan activity or an approved initiative addresses", async () => {
    const other = await db.thesisItem.create({ data: { acquisitionId, kind: "OBJECTIVE", title: "Modernise the platform", detail: "d", status: "APPROVED" } });
    let c = await getThesisCoverage(users.im.id, acquisitionId);
    expect([c.covered, c.total]).toEqual([0, 2]);
    const o = await createOpportunity(users.im.id, acquisitionId, input(3, { thesisItemId: other.id }));
    expect((await getThesisCoverage(users.im.id, acquisitionId)).covered).toBe(0); // proposed only
    await decideOpportunity(users.pd.id, acquisitionId, o.id, "APPROVED");
    c = await getThesisCoverage(users.im.id, acquisitionId);
    expect(c.rows.find((r) => r.id === other.id)).toMatchObject({ covered: true, initiatives: [expect.stringContaining("Automate monthly reporting")] });
    expect(c.rows.find((r) => r.id === thesisId)!.covered).toBe(false);
    await generateActivities(users.im.id, acquisitionId);
    expect((await getThesisCoverage(users.im.id, acquisitionId)).covered).toBe(2);
  });

  it("slides 19 to 24 read approved records only and stay draft until the current envelope is approved", async () => {
    const [, retention] = await planAndOpportunities();
    await setOverlapDecision(users.im.id, acquisitionId, retention, false, "Counted in pricing");
    const valueSlides = async () => (await getDeckPreview(users.im.id, acquisitionId)).filter((s) => s.number >= 19 && s.number <= 24);
    let slides = await valueSlides();
    expect(slides.map((s) => s.number)).toEqual([19, 20, 21, 22, 23, 24]);
    expect(slides.every((s) => s.isDraft)).toBe(true);

    await approveEnvelope(users.pd.id, acquisitionId, "");
    slides = await valueSlides();
    expect(slides.every((s) => !s.isDraft)).toBe(true);
    const t = (await getGrowth(users.im.id, acquisitionId)).envelope.totals!;
    const gbp = (n: number) => `£${n.toLocaleString("en-GB")}`;
    expect(slides.find((s) => s.number === 24)!.title).toBe(`${gbp(t.totalInvestment)} total investment for ${gbp(t.runRateEbitda)} a year in run-rate EBITDA`);
    expect(slides.find((s) => s.number === 20)!.title).toContain("3 approved opportunities");
    expect(slides.find((s) => s.number === 20)!.table!.rows.find((r) => r.cells[0].includes("Keep small legacy"))!.cells[4]).toBe("Counted elsewhere");
    const scenarios = slides.find((s) => s.number === 23)!;
    expect(scenarios.table!.rows.find((r) => r.cells[0].includes("Automate monthly reporting"))!.cells[2]).toBe("Month 27 · ROI 28.2%");
    const roadmap = slides.find((s) => s.number === 22)!;
    expect(roadmap.gantt!.rows).toHaveLength(3);
    expect(roadmap.title).toBe("3 quick wins in the first 100 days and 0 initiatives running to Day 180");
    expect(slides.find((s) => s.number === 19)!.title).toContain(`100-day plan budget: ${gbp(t.planOneOff)} one-off`);

    // A new proposal keeps slide 20 in draft; a change to what the envelope covers puts every slide back to draft.
    await createOpportunity(users.im.id, acquisitionId, input(0));
    expect((await valueSlides()).find((s) => s.number === 20)!.isDraft).toBe(true);
    await setContingency(users.pd.id, acquisitionId, 20);
    expect((await valueSlides()).every((s) => s.isDraft)).toBe(true);
  });
});
