/**
 * Generates the synthetic Project Brij pack: 20 documents, answer keys, recorded answers and the fact sheet.
 *
 *   pnpm tsx scripts/generate-brij-pack.ts
 *
 * Steps: check that the figures add up, write the files, read each one back with the app's own parsers, find every
 * quote in it, then save the recorded answers under the fingerprint the app looks for. It calls no AI.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { extractionOutputSchema } from "@/ai/prompts/extract-company-profile.v2";
import { assessmentOutputSchema } from "@/ai/prompts/propose-assessment.v1";
import { adjustmentsOutputSchema } from "@/ai/prompts/propose-adjustments.v1";
import { keyRolesOutputSchema } from "@/ai/prompts/propose-key-roles.v1";
import { obligationsOutputSchema } from "@/ai/prompts/propose-obligations.v1";
import { compareRisks, scoreRisk } from "@/modules/assessment/scoring";
import { parsePdfPages } from "@/modules/documents/parse";
import { textFingerprint } from "@/modules/documents/storage";
import { parseWordSections } from "@/modules/documents/word";
import { revenueToEbitda, summariseCase } from "@/modules/finance";
import { quoteAppearsIn } from "@/modules/knowledge-base/quote";
import { ADJUSTMENTS, ASSESSMENT, EXTRACTION, GROWTH, KEY_ROLES, OBLIGATIONS } from "./brij/answers";
import { DOCUMENTS } from "./brij/documents";
import { CONFLICTS, factSheet, type Totals } from "./brij/fact-sheet";
import { STATEMENT_FACTS } from "./brij/statement-facts";
import { buildCustomers, checkFigures } from "./brij/figures";
import { toPdf, toWord } from "./brij/render";
import { balanceAndCash, customerSchedule, financialPack, managementAccounts, supplierRegister } from "./brij/workbooks";

const ROOT = path.join(process.cwd(), "test-data/project-brij");
const FIXTURES = path.join(process.cwd(), "tests/fixtures/ai");
const GROSS_MARGIN = 64;
const IMPACTS = ["financial", "operational", "legal", "technology", "reputation", "people", "strategic"] as const;

/** Why each document is in the pack, shown in the fact sheet. */
const USE: Record<string, string> = {
  "01-letter-of-intent.pdf": "Price, assumptions and exclusivity",
  "02-information-memorandum.pdf": "The sellers' optimistic story",
  "03-investment-thesis.docx": "Goals and assumptions to test",
  "04-draft-share-purchase-agreement.docx": "Conditions and promises",
  "05-three-year-financial-pack.xlsx": "The true figures, read by code",
  "06-balance-sheet-and-cash-flow.xlsx": "Cash, debt and profit after tax",
  "07-management-accounts-and-budget.xlsx": "Shows trading behind budget",
  "08-customer-revenue-schedule.xlsx": "Retention, platform and leavers",
  "09-financial-due-diligence.docx": "Challenges the profit figure",
  "10-commercial-due-diligence.pdf": "Corrects the retention story",
  "11-legal-due-diligence.docx": "Ownership and consent problems",
  "12-technology-due-diligence.docx": "Slow migration and outages",
  "13-organisation-chart.docx": "Roles and leadership gaps",
  "14-management-interviews.docx": "The CTO's plan to leave",
  "15-product-roadmap-and-growth-workshop.docx": "Figures for Value Creation",
  "16-sample-customer-contracts.docx": "Renewal and consent terms",
  "17-supplier-and-licence-register.xlsx": "Supplier and licence exposure",
  "18-cyber-and-continuity-assessment.pdf": "Expired certificate, label incident",
  "19-hr-overview.docx": "Correct headcount and turnover",
  "20-acquirer-playbook.docx": "How the new owner works",
};

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

function save(folder: string, file: string, data: string | Uint8Array) {
  mkdirSync(folder, { recursive: true });
  writeFileSync(path.join(folder, file), data);
}

function saveRecording(kind: string, file: string, chunks: string[], prompt: string, output: unknown) {
  save(path.join(FIXTURES, kind), `${textFingerprint(chunks)}.json`, json({
    _note: `Hand-written stand-in for a recorded AI answer (decision D-11: recorded answers only). Keyed by the text fingerprint of project-brij/${file}. Prompt ${prompt}. Proposals for people to review.`,
    model: "recorded-fixture",
    output,
  }));
}

async function main() {
  checkFigures();
  const customers = buildCustomers();
  const docs = path.join(ROOT, "synthetic-documents");
  const keys = path.join(ROOT, "expected-results");

  const workbooks = {
    "05-three-year-financial-pack.xlsx": await financialPack(customers),
    "06-balance-sheet-and-cash-flow.xlsx": await balanceAndCash(),
    "07-management-accounts-and-budget.xlsx": await managementAccounts(),
    "08-customer-revenue-schedule.xlsx": await customerSchedule(customers),
    "17-supplier-and-licence-register.xlsx": await supplierRegister(),
  };
  for (const [file, wb] of Object.entries(workbooks)) save(docs, file, new Uint8Array(await wb.xlsx.writeBuffer()));

  const totals: Totals = { documents: [], risks: [], obligations: [], growth: [] };
  const conflictsAndGaps = { conflicts: CONFLICTS, missingFromInformationMemorandumAlone: ["ebitda", "ebitda_margin_pct", "gross_profit", "grr_pct", "logo_churn_pct", "top5_customer_concentration_pct", "security_certification"], missingAfterEveryDocument: [] };

  for (const doc of DOCUMENTS) {
    const pdf = doc.file.endsWith(".pdf");
    const data = new Uint8Array(pdf ? await toPdf(doc) : await toWord(doc));
    save(docs, doc.file, data);
    const chunks = pdf ? await parsePdfPages(data) : (await parseWordSections(data)).map((s) => s.text);
    /** Page or section number (from 1) that holds the quote. */
    const find = (quote: string) => {
      const at = chunks.findIndex((c) => quoteAppearsIn(quote, c));
      if (at < 0) throw new Error(`${doc.file} doesn't contain: "${quote}"`);
      return at + 1;
    };
    const evidence = (quote: string) => [{ section: find(quote), quote }];

    const facts = EXTRACTION[doc.file];
    if (facts) {
      const output = extractionOutputSchema.parse({
        facts: facts.facts.map((f) => ({ fieldKey: f.field, valueText: f.text, valueNumber: f.number ?? null, unit: f.unit ?? null, period: f.period ?? null, page: find(f.quote), quote: f.quote, sourceType: f.source ?? "MANAGEMENT", confidence: "HIGH" })),
        gapsNoticed: facts.gaps.map(([topic, note]) => ({ topic, note, page: null })),
      });
      saveRecording("extraction", doc.file, chunks, "extract-company-profile.v2", output);
      save(keys, doc.file.replace(/\.\w+$/, ".facts.json"), json({ document: doc.file, facts: output.facts.map((f) => ({ field: f.fieldKey, value: f.valueNumber ?? f.valueText, period: f.period, page: f.page })) }));
    }

    const a = ASSESSMENT[doc.file];
    if (a) {
      const output = assessmentOutputSchema.parse({
        thesisItems: (a.thesis ?? []).map((x) => ({ kind: x.kind, title: x.title, detail: x.detail, successMeasure: x.measure ?? null, evidence: evidence(x.quote) })),
        findings: (a.findings ?? []).map((x) => ({ ref: x.ref, workstream: x.ws, kind: x.kind, title: x.title, detail: x.detail, evidence: evidence(x.quote) })),
        risks: (a.risks ?? []).map((x) => ({ workstream: x.ws, title: x.title, description: x.description, consequence: x.consequence, impacts: Object.fromEntries(IMPACTS.map((k) => [k, x.impacts[k] ?? null])), likelihood: x.likelihood, urgency: x.urgency, confidence: "MEDIUM", mitigation: x.mitigation, ownerRole: x.owner, findingRef: x.finding, evidence: evidence(x.quote) })),
        maturity: (a.maturity ?? []).map((x) => ({ workstream: x.ws, currentLevel: x.level, rationale: x.why, evidence: evidence(x.quote) })),
      });
      saveRecording("assessment", doc.file, chunks, "propose-assessment.v1", output);
      const risks = output.risks.map((r) => ({ title: r.title, urgency: r.urgency, ...scoreRisk(r) })).sort(compareRisks);
      totals.risks.push(...risks.map((r) => ({ title: r.title, score: r.score, band: r.bandLabel, escalate: r.escalate, file: doc.file })));
      save(keys, doc.file.replace(/\.\w+$/, ".assessment.json"), json({
        document: doc.file,
        thesisItems: output.thesisItems.length,
        findings: output.findings.length,
        risks: risks.map((r) => ({ title: r.title, score: r.score, band: r.band, escalate: r.escalate })),
        maturity: Object.fromEntries(output.maturity.map((m) => [m.workstream, m.currentLevel])),
      }));
    }

    const o = OBLIGATIONS[doc.file];
    if (o) {
      const output = obligationsOutputSchema.parse({ obligations: o.map((x) => ({ kind: x.kind, title: x.title, detail: x.detail, workstream: x.ws, discretionary: x.optional ?? false, deadlineText: x.deadline, dueDay: x.day, ownerRole: x.owner, evidence: evidence(x.quote) })) });
      saveRecording("obligations", doc.file, chunks, "propose-obligations.v1", output);
      const label = { CONDITION_PRECEDENT: "Condition", PRE_CLOSE: "Before completion", POST_CLOSE: "After completion", COMMITMENT: "Commitment" };
      totals.obligations.push(...o.map((x) => ({ title: x.title, kind: label[x.kind], day: x.day, optional: x.optional ?? false })));
      save(keys, doc.file.replace(/\.\w+$/, ".obligations.json"), json({ document: doc.file, obligations: output.obligations.map((x) => ({ title: x.title, kind: x.kind, dueDay: x.dueDay, discretionary: x.discretionary })) }));
    }

    const adjustments = ADJUSTMENTS[doc.file];
    if (adjustments) {
      const output = adjustmentsOutputSchema.parse({ items: adjustments.map((x) => ({ kind: x.kind, title: x.title, period: "FY2026", sellersAmount: x.sellers, supportedAmount: x.supported, reason: x.reason, evidence: evidence(x.quote) })) });
      saveRecording("adjustments", doc.file, chunks, "propose-adjustments.v1", output);
      // Totals are the ones printed in the document, not worked out here.
      save(keys, doc.file.replace(/\.\w+$/, ".adjustments.json"), json({ document: doc.file, items: output.items.map((x) => ({ kind: x.kind, title: x.title, sellers: x.sellersAmount, supported: x.supportedAmount })), stated: { sellersAdjustedEbitda: 1_394_000, supportedAdjustedEbitda: 1_258_000, netCashAfterDebtLike: 435_400 } }));
    }

    const keyRoles = KEY_ROLES[doc.file];
    if (keyRoles) {
      const output = keyRolesOutputSchema.parse({
        roles: keyRoles.map((x) => ({ title: x.title, workstream: x.ws, holderName: x.holder ?? null, vacant: x.vacant ?? false, critical: x.critical ?? false, why: x.why, noticeMonths: x.notice ?? null, standIn: x.standIn ?? null, leavesAfterMonths: x.leaves ?? null, handoverMonths: x.handover ?? null, retention: x.retention ?? "UNKNOWN", evidence: x.quotes.flatMap(evidence) })),
      });
      saveRecording("key-roles", doc.file, chunks, "propose-key-roles.v1", output);
      save(keys, doc.file.replace(/\.\w+$/, ".key-roles.json"), json({ document: doc.file, roles: output.roles.map((r) => ({ title: r.title, critical: r.critical, vacant: r.vacant, noticeMonths: r.noticeMonths, leavesAfterMonths: r.leavesAfterMonths, handoverMonths: r.handoverMonths })) }));
    }

    if (doc.file.startsWith("15-")) {
      const results = GROWTH.map((g) => {
        find(g.quote);
        const results = Object.fromEntries(Object.entries(g.cases).map(([name, [oneOffCost, implementationMonths, recurringCostPerYear, benefit, benefitStartMonth, rampMonths]]) => {
          const annualBenefit = g.benefitType === "REVENUE" ? revenueToEbitda(benefit, GROSS_MARGIN).value! : benefit;
          const s = summariseCase({ oneOffCost, implementationMonths, recurringCostPerYear, annualBenefit, benefitStartMonth, rampMonths });
          return [name, { inputs: { oneOffCost, implementationMonths, recurringCostPerYear, annualBenefit: benefit, benefitStartMonth, rampMonths }, annualEbitdaBenefit: annualBenefit, paybackMonth: s.payback.value, roi3YearPct: s.roi.value, sixMonthBenefit: s.sixMonth.value, runRateEbitda: s.runRate.value }];
        }));
        return { typeKey: g.typeKey, title: g.title, benefitType: g.benefitType, target: g.target, quote: g.quote, cases: results };
      });
      const gbp = (n: number | null) => (n === null ? "-" : `${n < 0 ? "-" : ""}£${Math.abs(n).toLocaleString("en-GB")}`);
      totals.growth = results.map((r) => ({ title: r.title, benefit: gbp(r.cases.BASE.annualEbitdaBenefit), payback: r.cases.BASE.paybackMonth === null ? "Not within 36" : String(r.cases.BASE.paybackMonth), roi: `${r.cases.BASE.roi3YearPct}%`, runRate: gbp(r.cases.BASE.runRateEbitda) }));
      save(keys, "15-growth.json", json({ document: doc.file, grossMarginPct: GROSS_MARGIN, opportunities: results, overlap: [GROWTH[1].title, GROWTH[2].title] }));
    }
    const parts = a ? [[a.thesis, "thesis item"], [a.findings, "finding"], [a.risks, "risk"], [a.maturity, "maturity rating"]].flatMap(([list, word]) => (list?.length ? [`${list.length} ${word}${list.length === 1 ? "" : "s"}`] : [])) : [];
    totals.documents.push({ file: doc.file, use: USE[doc.file], facts: facts ? facts.facts.length : null, assessment: parts.join(", "), obligations: o ? o.length : null });
  }

  for (const file of Object.keys(workbooks)) totals.documents.push({ file, use: USE[file], facts: file.startsWith("05") ? 23 : file.startsWith("06") ? STATEMENT_FACTS.length : null, assessment: "", obligations: null });
  totals.documents.sort((x, y) => x.file.localeCompare(y.file));
  totals.risks.sort((x, y) => y.score - x.score || x.title.localeCompare(y.title));
  save(keys, "06-balance-sheet-and-cash-flow.facts.json", json({ document: "06-balance-sheet-and-cash-flow.xlsx", facts: STATEMENT_FACTS }));
  save(keys, "conflicts-and-gaps.json", json(conflictsAndGaps));
  const sheet = factSheet(totals);
  save(ROOT, sheet.file, new Uint8Array(await toWord(sheet)));
  console.log(`Wrote ${totals.documents.length} documents, ${totals.risks.length} risks, ${totals.obligations.length} obligations. Growth:`, totals.growth);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
