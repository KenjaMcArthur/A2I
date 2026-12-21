import { createHash } from "node:crypto";
import { db } from "@/lib/db";
import type { AcquisitionRole } from "@/generated/prisma/enums";
import { investmentEnvelope, marginPct, revenueToEbitda, sensitivity, summariseCase, cashProfile, type CaseInputs, type Calculation } from "@/modules/finance";
import { requireAcquisitionAccess } from "@/security/access";
import { GrowthError } from "./errors";
import { findOverlaps } from "./scoring";

/**
 * Integration economics (FR-25): business case results and the consolidated investment envelope. All figures
 * come from src/modules/finance (product rule 3). Revenue benefits are turned into EBITDA with the approved gross
 * margin; without an approved margin, revenue cases are shown as not calculable rather than guessed.
 */
const PD_ONLY: AcquisitionRole[] = ["PORTFOLIO_DIRECTOR"];

/** Gross margin from the latest period where both gross profit and revenue are approved facts. */
export async function approvedGrossMargin(acquisitionId: string): Promise<(Calculation & { period: string }) | null> {
  const facts = await db.fact.findMany({ where: { acquisitionId, status: "APPROVED", fieldKey: { in: ["gross_profit", "revenue"] }, period: { not: null } } });
  const periods = [...new Set(facts.map((f) => f.period!))].sort().reverse();
  for (const period of periods) {
    const gp = facts.find((f) => f.fieldKey === "gross_profit" && f.period === period);
    const rev = facts.find((f) => f.fieldKey === "revenue" && f.period === period);
    if (gp?.valueNumber != null && rev?.valueNumber != null) {
      const m = marginPct(Number(gp.valueNumber), Number(rev.valueNumber), "Gross margin");
      if (m.value !== null) return { ...m, period };
    }
  }
  return null;
}

type CaseRow = { oneOffCost: number; implementationMonths: number; recurringCostPerYear: number; annualBenefit: number; benefitStartMonth: number; rampMonths: number };

/** The figures the finance engine works with: benefit as EBITDA. Null when a revenue benefit has no approved margin. */
export function caseInputs(c: CaseRow, benefitType: "REVENUE" | "COST_SAVING", marginPctValue: number | null): CaseInputs | null {
  let annualBenefit = c.annualBenefit;
  if (benefitType === "REVENUE") {
    if (marginPctValue === null) return null;
    annualBenefit = revenueToEbitda(c.annualBenefit, marginPctValue).value!;
  }
  return { oneOffCost: c.oneOffCost, implementationMonths: c.implementationMonths, recurringCostPerYear: c.recurringCostPerYear, annualBenefit, benefitStartMonth: c.benefitStartMonth, rampMonths: c.rampMonths };
}

/** Results for one scenario: summary, plus sensitivity and the monthly profile for the base case. */
export function caseResults(inputs: CaseInputs | null, withDetail: boolean) {
  if (!inputs) return null;
  return { inputs, ...summariseCase(inputs), sensitivity: withDetail ? sensitivity(inputs) : null, profile: withDetail ? cashProfile(inputs) : null };
}

/** What the Portfolio Director approves: plan activity costs, approved opportunities' base cases and contingency. */
export async function envelopeContent(acquisitionId: string) {
  const [acquisition, activities, opps, margin] = await Promise.all([
    db.acquisition.findUniqueOrThrow({ where: { id: acquisitionId }, select: { contingencyPct: true } }),
    db.activity.findMany({ where: { acquisitionId, removed: false }, select: { ref: true, title: true, costGbp: true, effortDays: true }, orderBy: { ref: "asc" } }),
    db.opportunity.findMany({ where: { acquisitionId, status: "APPROVED" }, include: { cases: { where: { scenario: "BASE" } } }, orderBy: { ref: "asc" } }),
    approvedGrossMargin(acquisitionId),
  ]);
  const initiatives = opps.map((o) => {
    const base = o.cases[0];
    const inputs = base ? caseInputs(base, o.benefitType, margin?.value ?? null) : null;
    return { ref: o.ref, title: o.title, countBenefit: o.countBenefit, benefitType: o.benefitType, base: base ? { oneOffCost: base.oneOffCost, implementationMonths: base.implementationMonths, recurringCostPerYear: base.recurringCostPerYear, annualBenefit: base.annualBenefit, benefitStartMonth: base.benefitStartMonth, rampMonths: base.rampMonths } : null, inputs };
  });
  const calculable = initiatives.every((i) => i.inputs !== null);
  const totals = calculable
    ? investmentEnvelope({
        planCosts: activities.map((a) => a.costGbp ?? 0),
        // An initiative whose benefit is counted elsewhere (overlap decision) adds its costs but no benefit.
        initiatives: initiatives.map((i) => (i.countBenefit ? i.inputs! : { ...i.inputs!, annualBenefit: 0 })),
        contingencyPct: acquisition.contingencyPct,
      })
    : null;
  const content = {
    contingencyPct: acquisition.contingencyPct,
    grossMarginPct: margin?.value ?? null,
    activities: activities.map((a) => ({ ref: a.ref, costGbp: a.costGbp, effortDays: a.effortDays })),
    initiatives: initiatives.map(({ inputs: _inputs, ...rest }) => rest),
  };
  const hash = createHash("sha256").update(JSON.stringify(content)).digest("hex");
  return { content, hash, totals, initiatives, activities, margin, calculable };
}

/** Why the envelope can't be approved yet, if anything. */
export async function envelopeProblems(acquisitionId: string): Promise<string[]> {
  const [env, waiting, all] = await Promise.all([
    envelopeContent(acquisitionId),
    db.opportunity.count({ where: { acquisitionId, status: "PROPOSED" } }),
    db.opportunity.findMany({ where: { acquisitionId, status: { in: ["PROPOSED", "APPROVED"] } } }),
  ]);
  const overlaps = findOverlaps(all).filter((g) => !g.resolved);
  return [
    ...(env.activities.length === 0 ? ["The 100-day plan has no activities yet."] : []),
    ...(waiting ? [`${waiting} opportunit${waiting === 1 ? "y awaits" : "ies await"} a decision.`] : []),
    ...(overlaps.length ? [`Overlapping benefits need a decision: ${overlaps.map((g) => g.items.map((i) => i.ref).join(" and ")).join("; ")}.`] : []),
    ...(env.calculable ? [] : ["Revenue benefits need an approved gross margin (approve revenue and gross profit for the same year)."]),
  ];
}

async function audit(acquisitionId: string, actorId: string, action: string, entityType: string, entityId: string, before?: object, after?: object) {
  await db.auditEvent.create({ data: { acquisitionId, actorId, action, entityType, entityId, before, after } });
}

/** The Portfolio Director sets the contingency on one-off costs. */
export async function setContingency(actorId: string, acquisitionId: string, pct: number) {
  await requireAcquisitionAccess(actorId, acquisitionId, PD_ONLY);
  if (!Number.isInteger(pct) || pct < 0 || pct > 50) throw new GrowthError("Contingency must be a whole percentage from 0 to 50.");
  const before = await db.acquisition.findUniqueOrThrow({ where: { id: acquisitionId }, select: { contingencyPct: true } });
  await db.acquisition.update({ where: { id: acquisitionId }, data: { contingencyPct: pct } });
  await audit(acquisitionId, actorId, "envelope.contingency_set", "Acquisition", acquisitionId, before, { contingencyPct: pct });
}

/** The Portfolio Director approves the investment envelope. Any later change to what it covers needs approval again. */
export async function approveEnvelope(actorId: string, acquisitionId: string, note: string) {
  await requireAcquisitionAccess(actorId, acquisitionId, PD_ONLY);
  const problems = await envelopeProblems(acquisitionId);
  if (problems.length) throw new GrowthError(`The envelope can't be approved yet. ${problems.join(" ")}`);
  const { content, hash, totals } = await envelopeContent(acquisitionId);
  const latest = await db.envelopeApproval.findFirst({ where: { acquisitionId }, orderBy: { createdAt: "desc" } });
  if (latest?.contentHash === hash) throw new GrowthError("This version of the envelope is already approved.");
  const approval = await db.envelopeApproval.create({ data: { acquisitionId, approvedById: actorId, note: note.trim().slice(0, 1000) || null, contentHash: hash, snapshot: { ...content, totals } } });
  await audit(acquisitionId, actorId, "envelope.approved", "EnvelopeApproval", approval.id, undefined, { hash, totals });
  return approval;
}

/** Is the latest envelope approval still current (nothing it covers has changed)? */
export async function envelopeApprovalStatus(acquisitionId: string) {
  const [latest, { hash }] = await Promise.all([db.envelopeApproval.findFirst({ where: { acquisitionId }, orderBy: { createdAt: "desc" } }), envelopeContent(acquisitionId)]);
  if (!latest) return null;
  const approver = await db.user.findUnique({ where: { id: latest.approvedById }, select: { name: true } });
  return { at: latest.createdAt, by: approver?.name ?? "Unknown", note: latest.note, current: latest.contentHash === hash };
}
