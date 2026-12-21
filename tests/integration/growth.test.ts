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

describe("overlaps and the investment envelope (FR-25)", () => {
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
