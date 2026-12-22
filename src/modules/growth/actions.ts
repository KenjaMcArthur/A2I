"use server";

import { refresh } from "next/cache";
import { getCurrentUser } from "@/security/session";
import { AccessDeniedError } from "@/security/access";
import type { ActionState } from "@/modules/assessment/actions";
import { GrowthError } from "./errors";
import { approveEnvelope, setContingency } from "./economics";
import { SCENARIOS } from "./library";
import { createOpportunity, decideOpportunity, setOverlapDecision, setRankOverride, updateOpportunity, type CaseInput, type OpportunityInput } from "./opportunities";

/**
 * Server actions for the Value Creation page. Every action re-checks the signed-in user, and the service it
 * calls re-checks their role, so a hidden button is never the only protection.
 */
const ROLE_MESSAGE = "Your role on this acquisition can't do this.";

async function handle(run: () => Promise<string | void>): Promise<ActionState> {
  let message: string | void;
  try {
    message = await run();
  } catch (e) {
    if (e instanceof GrowthError) return { error: e.message };
    if (e instanceof AccessDeniedError) return { error: ROLE_MESSAGE };
    throw e;
  }
  refresh();
  return message ? { message } : {};
}

const text = (form: FormData, name: string) => String(form.get(name) ?? "");
/** Whole numbers only; "60,000" and "£60000" are accepted. Anything else becomes NaN, which the service refuses. */
const num = (form: FormData, name: string) => {
  const raw = text(form, name).replace(/[£,\s]/g, "");
  return raw === "" ? Number.NaN : Number(raw);
};

function readInput(form: FormData): OpportunityInput {
  const link = text(form, "link"); // "thesis:<id>" or "finding:<id>"
  const [kind, linkId] = link.split(":");
  const cases = Object.fromEntries(
    SCENARIOS.map((s) => {
      const p = s.toLowerCase();
      const c: CaseInput = {
        oneOffCost: num(form, `${p}.oneOffCost`),
        implementationMonths: num(form, `${p}.implementationMonths`),
        recurringCostPerYear: num(form, `${p}.recurringCostPerYear`),
        annualBenefit: num(form, `${p}.annualBenefit`),
        benefitStartMonth: num(form, `${p}.benefitStartMonth`),
        rampMonths: num(form, `${p}.rampMonths`),
        basis: text(form, `${p}.basis`) as CaseInput["basis"],
        assumptions: text(form, `${p}.assumptions`),
      };
      return [s, c];
    }),
  ) as OpportunityInput["cases"];
  const versionId = text(form, "sourceVersionId");
  const quote = text(form, "sourceQuote");
  return {
    typeKey: text(form, "typeKey"),
    title: text(form, "title"),
    description: text(form, "description"),
    workstream: text(form, "workstream"),
    benefitType: text(form, "benefitType") as OpportunityInput["benefitType"],
    benefitTarget: text(form, "benefitTarget"),
    successMeasure: text(form, "successMeasure"),
    thesisItemId: kind === "thesis" ? linkId : null,
    findingId: kind === "finding" ? linkId : null,
    valueScore: num(form, "valueScore"),
    effortScore: num(form, "effortScore"),
    speedScore: num(form, "speedScore"),
    riskScore: num(form, "riskScore"),
    alignmentScore: num(form, "alignmentScore"),
    cases,
    source: quote.trim() ? { versionId, quote } : null,
  };
}

export async function createOpportunityAction(acquisitionId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  return handle(async () => {
    const o = await createOpportunity(user.id, acquisitionId, readInput(form));
    return `${o.ref} proposed. A Portfolio Director approves it.`;
  });
}

export async function updateOpportunityAction(acquisitionId: string, id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  return handle(async () => {
    await updateOpportunity(user.id, acquisitionId, id, readInput(form));
    return "Saved. It now waits for the Portfolio Director to approve it.";
  });
}

export async function decideOpportunityAction(acquisitionId: string, id: string, decision: "APPROVED" | "REJECTED", _prev: ActionState, form?: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  return handle(() => decideOpportunity(user.id, acquisitionId, id, decision, form ? text(form, "note") : ""));
}

export async function overlapDecisionAction(acquisitionId: string, id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  return handle(() => setOverlapDecision(user.id, acquisitionId, id, text(form, "count") === "yes", text(form, "note")));
}

export async function rankOverrideAction(acquisitionId: string, id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  const raw = text(form, "rank").trim();
  return handle(() => setRankOverride(user.id, acquisitionId, id, raw === "" ? null : Number(raw), text(form, "reason")));
}

export async function setContingencyAction(acquisitionId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  return handle(() => setContingency(user.id, acquisitionId, num(form, "contingencyPct")));
}

export async function approveEnvelopeAction(acquisitionId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  return handle(async () => {
    await approveEnvelope(user.id, acquisitionId, text(form, "note"));
    return "Investment envelope approved.";
  });
}
