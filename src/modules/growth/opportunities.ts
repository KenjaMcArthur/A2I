import { db } from "@/lib/db";
import type { AcquisitionRole } from "@/generated/prisma/enums";
import { isWorkstream } from "@/modules/assessment/library";
import { checkCase, type CaseInputs } from "@/modules/finance";
import { quoteAppearsIn } from "@/modules/knowledge-base/quote";
import { EDITOR_ROLES, requireAcquisitionAccess } from "@/security/access";
import { GrowthError } from "./errors";
import { opportunityType, SCENARIOS, type ScenarioKey } from "./library";
import { checkScores, type Scores } from "./scoring";

/**
 * Growth opportunities and their business cases (FR-11, FR-12). People write them, from the starter library or
 * their own idea, and link each to an approved thesis item or finding. Integration Managers and Portfolio
 * Directors propose and edit; only a Portfolio Director approves. Changing an approved opportunity sends it back
 * for approval. No AI is involved. Every change writes an AuditEvent.
 */
const PD_ONLY: AcquisitionRole[] = ["PORTFOLIO_DIRECTOR"];

export type CaseInput = CaseInputs & { basis: "MANAGEMENT_ESTIMATE" | "ASSUMPTION" | "ILLUSTRATIVE"; assumptions: string };

export type OpportunityInput = Scores & {
  typeKey: string;
  title: string;
  description: string;
  workstream: string;
  benefitType: "REVENUE" | "COST_SAVING";
  benefitTarget: string;
  successMeasure: string;
  thesisItemId: string | null;
  findingId: string | null;
  cases: Record<ScenarioKey, CaseInput>;
  /** Optional source: an exact quote from a document version of this acquisition, checked by code. */
  source?: { versionId: string; quote: string } | null;
};

async function audit(acquisitionId: string, actorId: string, action: string, entityId: string, before?: object, after?: object) {
  await db.auditEvent.create({ data: { acquisitionId, actorId, action, entityType: "Opportunity", entityId, before, after } });
}

function text(value: string, what: string, max = 1000): string {
  const t = (value ?? "").trim();
  if (!t) throw new GrowthError(`${what} can't be empty.`);
  if (t.length > max) throw new GrowthError(`${what} is too long (at most ${max} characters).`);
  return t;
}

async function validate(acquisitionId: string, input: OpportunityInput) {
  if (!opportunityType(input.typeKey)) throw new GrowthError("Choose an initiative type from the list.");
  if (!isWorkstream(input.workstream)) throw new GrowthError("Choose a workstream from the list.");
  if (input.benefitType !== "REVENUE" && input.benefitType !== "COST_SAVING") throw new GrowthError("Choose revenue or cost saving.");
  try {
    checkScores(input);
  } catch (e) {
    throw new GrowthError((e as Error).message);
  }
  if (!input.thesisItemId && !input.findingId) throw new GrowthError("Link the opportunity to an approved thesis item or finding.");
  if (input.thesisItemId && !(await db.thesisItem.findFirst({ where: { id: input.thesisItemId, acquisitionId, status: "APPROVED" } }))) throw new GrowthError("That thesis item isn't approved.");
  if (input.findingId && !(await db.finding.findFirst({ where: { id: input.findingId, acquisitionId, status: "APPROVED" } }))) throw new GrowthError("That finding isn't approved.");
  for (const s of SCENARIOS) {
    const c = input.cases[s];
    if (!c) throw new GrowthError("Enter all three scenarios: downside, base and upside.");
    try {
      checkCase(c);
    } catch (e) {
      throw new GrowthError(`${s.charAt(0)}${s.slice(1).toLowerCase()} case: ${(e as Error).message}`);
    }
    for (const k of ["oneOffCost", "recurringCostPerYear", "annualBenefit"] as const) {
      if (!Number.isInteger(c[k])) throw new GrowthError("Enter costs and benefits in whole pounds.");
    }
    if (!["MANAGEMENT_ESTIMATE", "ASSUMPTION", "ILLUSTRATIVE"].includes(c.basis)) throw new GrowthError("Say whether each case is a management estimate, an assumption or illustrative.");
    text(c.assumptions, "Assumptions", 2000);
  }
  const { DOWNSIDE: d, BASE: b, UPSIDE: u } = input.cases;
  if (!(d.annualBenefit <= b.annualBenefit && b.annualBenefit <= u.annualBenefit)) throw new GrowthError("The downside benefit can't be above the base, or the base above the upside.");
}

/** Find the quote in the chosen document version. A quote that isn't there is refused (product rule 2). */
async function citationFor(acquisitionId: string, source: OpportunityInput["source"]) {
  if (!source?.quote?.trim()) return null;
  const version = await db.documentVersion.findFirst({ where: { id: source.versionId, acquisitionId }, include: { chunks: true } });
  if (!version) throw new GrowthError("Choose one of this acquisition's documents.");
  const chunk = version.chunks.find((c) => quoteAppearsIn(source.quote, c.text));
  if (!chunk) throw new GrowthError("That quote wasn't found in the document. Copy it exactly, or leave the source empty.");
  return { chunkId: chunk.id, quote: source.quote.trim().slice(0, 1000), quoteVerified: true };
}

const caseRows = (cases: OpportunityInput["cases"]) =>
  SCENARIOS.map((scenario) => {
    const c = cases[scenario];
    return {
      scenario,
      oneOffCost: c.oneOffCost,
      implementationMonths: c.implementationMonths,
      recurringCostPerYear: c.recurringCostPerYear,
      annualBenefit: c.annualBenefit,
      benefitStartMonth: c.benefitStartMonth,
      rampMonths: c.rampMonths,
      basis: c.basis,
      assumptions: c.assumptions.trim(),
    };
  });

function fields(input: OpportunityInput) {
  return {
    typeKey: input.typeKey,
    title: text(input.title, "Title", 200),
    description: text(input.description, "Description", 2000),
    workstream: input.workstream,
    benefitType: input.benefitType,
    benefitTarget: text(input.benefitTarget, "Where the benefit comes from", 200),
    successMeasure: text(input.successMeasure, "Success measure", 500),
    thesisItemId: input.thesisItemId,
    findingId: input.findingId,
    valueScore: input.valueScore,
    effortScore: input.effortScore,
    speedScore: input.speedScore,
    riskScore: input.riskScore,
    alignmentScore: input.alignmentScore,
  };
}

export async function createOpportunity(actorId: string, acquisitionId: string, input: OpportunityInput) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  await validate(acquisitionId, input);
  const citation = await citationFor(acquisitionId, input.source);
  const count = await db.opportunity.count({ where: { acquisitionId } });
  const ref = `G-${String(count + 1).padStart(2, "0")}`;
  const opp = await db.opportunity.create({
    data: {
      acquisitionId,
      ref,
      ...fields(input),
      proposedById: actorId,
      cases: { create: caseRows(input.cases) },
      citations: citation ? { create: citation } : undefined,
    },
  });
  await audit(acquisitionId, actorId, "opportunity.proposed", opp.id, undefined, { ref, title: opp.title, cases: caseRows(input.cases) });
  return opp;
}

/** Edit an opportunity and its cases. An approved one goes back to "proposed" for the Portfolio Director. */
export async function updateOpportunity(actorId: string, acquisitionId: string, id: string, input: OpportunityInput) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  const before = await db.opportunity.findFirst({ where: { id, acquisitionId }, include: { cases: true } });
  if (!before) throw new GrowthError("Opportunity not found.");
  if (before.status === "REJECTED") throw new GrowthError("A rejected opportunity can't be edited; add a new one instead.");
  await validate(acquisitionId, input);
  const citation = input.source === undefined ? undefined : await citationFor(acquisitionId, input.source);
  await db.$transaction([
    db.businessCase.deleteMany({ where: { opportunityId: id } }),
    ...(citation !== undefined ? [db.citation.deleteMany({ where: { opportunityId: id } })] : []),
    db.opportunity.update({
      where: { id },
      data: {
        ...fields(input),
        status: "PROPOSED",
        decidedById: null,
        decidedAt: null,
        decisionNote: null,
        cases: { create: caseRows(input.cases) },
        citations: citation ? { create: citation } : undefined,
      },
    }),
  ]);
  await audit(acquisitionId, actorId, before.status === "APPROVED" ? "opportunity.changed_after_approval" : "opportunity.edited", id, { ...before, cases: before.cases }, { ...fields(input), cases: caseRows(input.cases) });
}

/** Only a Portfolio Director approves or rejects. Rejection needs a reason. */
export async function decideOpportunity(actorId: string, acquisitionId: string, id: string, decision: "APPROVED" | "REJECTED", note = "") {
  await requireAcquisitionAccess(actorId, acquisitionId, PD_ONLY);
  const opp = await db.opportunity.findFirst({ where: { id, acquisitionId } });
  if (!opp) throw new GrowthError("Opportunity not found.");
  if (opp.status !== "PROPOSED") throw new GrowthError("Only a proposed opportunity can be decided.");
  if (decision === "REJECTED" && !note.trim()) throw new GrowthError("Give a reason for rejecting it.");
  await db.opportunity.update({ where: { id }, data: { status: decision, decidedById: actorId, decidedAt: new Date(), decisionNote: note.trim().slice(0, 1000) || null } });
  await audit(acquisitionId, actorId, decision === "APPROVED" ? "opportunity.approved" : "opportunity.rejected", id, { status: opp.status }, { status: decision, note });
}

/** Overlap decision: leave this opportunity's benefit out of the totals, or record why it is separate. */
export async function setOverlapDecision(actorId: string, acquisitionId: string, id: string, countBenefit: boolean, note: string) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  const opp = await db.opportunity.findFirst({ where: { id, acquisitionId } });
  if (!opp) throw new GrowthError("Opportunity not found.");
  const reason = text(note, "The reason", 1000);
  await db.opportunity.update({ where: { id }, data: { countBenefit, overlapNote: reason } });
  await audit(acquisitionId, actorId, "opportunity.overlap_decided", id, { countBenefit: opp.countBenefit, overlapNote: opp.overlapNote }, { countBenefit, overlapNote: reason });
}

/** Pin an opportunity to a rank (1 = top) with a reason, or clear the pin (rank null). */
export async function setRankOverride(actorId: string, acquisitionId: string, id: string, rank: number | null, reason: string) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  const opp = await db.opportunity.findFirst({ where: { id, acquisitionId } });
  if (!opp) throw new GrowthError("Opportunity not found.");
  if (rank !== null && (!Number.isInteger(rank) || rank < 1 || rank > 99)) throw new GrowthError("The rank must be a whole number from 1.");
  const why = rank === null ? null : text(reason, "The reason", 500);
  await db.opportunity.update({ where: { id }, data: { rankOverride: rank, overrideReason: why } });
  await audit(acquisitionId, actorId, "opportunity.rank_set", id, { rankOverride: opp.rankOverride }, { rankOverride: rank, reason: why });
}
