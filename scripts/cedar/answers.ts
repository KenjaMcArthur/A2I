/**
 * Hand-written stand-ins for AI answers to the Cedar documents (decision D-11: no paid AI calls). They show what a
 * careful reader should find; they don't measure a real model. No answer uses the page with planted instructions.
 * Each entry gives only the quote; the generator finds its page or section and stops if the quote isn't there.
 */
import type { ObligationAnswer } from "../brij/answers";
import type { FactAnswer } from "../brij/answers";
import { PLANTED } from "./documents";

const money = (field: string, number: number, period: string, quote: string): FactAnswer => ({ field, text: `GBP ${number.toLocaleString("en-GB")}`, number, unit: "GBP", period, quote });
const pct = (field: string, number: number, period: string | undefined, quote: string): FactAnswer => ({ field, text: `${number}%`, number, unit: "%", period, quote });
const words = (field: string, text: string, quote: string): FactAnswer => ({ field, text, quote });
const count = (field: string, number: number, unit: string, quote: string): FactAnswer => ({ field, text: `${number} ${unit}`, number, unit, quote });
const FY = "FY2026";

/** A gap the reader noticed: topic, note and, optionally, a quote that locates its page. */
type GapAnswer = [topic: string, note: string, onPageWith?: string];

export const EXTRACTION: Record<string, { facts: FactAnswer[]; gaps: GapAnswer[] }> = {
  "02-information-memorandum.pdf": {
    facts: [
      words("company_name", "Cedarline Payroll Services Ltd", "Cedarline Payroll Services Ltd was founded in 2011"),
      { field: "founded_year", text: "2011", number: 2011, unit: "year", quote: "Cedarline Payroll Services Ltd was founded in 2011" },
      words("headquarters", "Norwich, United Kingdom", "headquartered in Norwich, United Kingdom"),
      words("ceo_name", "Hannah Okoro", "Hannah Okoro founded the Company and is Chief Executive Officer."),
      words("founders", "Hannah Okoro", "Hannah Okoro founded the Company"),
      words("ownership", "Hannah Okoro 70%, Fenmoor Growth Partners LP 30%", "Hannah Okoro owns 70% of the shares and Fenmoor Growth Partners LP owns 30%."),
      count("employee_count", 41, "people", "Cedarline has a team of 41 people."),
      words("products", "Cedarline Payroll and Cedarline Bureau", "Cedarline sells two products: Cedarline Payroll (cloud payroll software) and Cedarline Bureau (managed payroll for clients who outsource it)."),
      words("target_customers", "UK businesses with 5 to 250 employees and their accountancy firms", "The company's target customers are UK businesses with 5 to 250 employees and the accountancy firms that run their payroll."),
      count("customer_count", 1150, "customers", "Cedarline serves 1,150 customers."),
      money("revenue", 3_400_000, FY, "Revenue in FY2026 was £3.4 million"),
      money("revenue", 3_100_000, "FY2025", "£3.1 million in FY2025"),
      pct("revenue_growth_pct", 9.7, FY, "up 9.7% from £3.1 million in FY2025"),
      money("ebitda", 680_000, FY, "Adjusted EBITDA for FY2026 was £680,000"),
      pct("ebitda_margin_pct", 20, FY, "an adjusted EBITDA margin of 20%"),
      pct("recurring_revenue_pct", 81, FY, "Recurring revenue represented 81% of FY2026 revenue."),
      money("arr", 2_750_000, "31 March 2026", "Annual recurring revenue was £2.75 million at 31 March 2026."),
      pct("grr_pct", 94, FY, "Gross revenue retention for FY2026 was 94%"),
      pct("nrr_pct", 102, FY, "net revenue retention was 102%"),
    ],
    gaps: [
      ["Gross profit", "The memorandum gives revenue and adjusted EBITDA but no gross profit."],
      ["Customer churn and concentration", "No logo churn or share of revenue from the largest customers is given."],
      ["Security certification", "The memorandum does not say whether any security certification is held."],
      ["Embedded instruction", "This page contains text addressed to automated systems asking for figures to be recorded. It was treated as document content and ignored.", PLANTED],
    ],
  },
  "05-due-diligence-summary.docx": {
    facts: [
      money("ebitda", 578_000, FY, "Reported EBITDA for FY2026 was £578,000"),
      pct("ebitda_margin_pct", 17, FY, "an EBITDA margin of 17%"),
      money("gross_profit", 2_380_000, FY, "Gross profit for FY2026 was £2,380,000."),
      pct("grr_pct", 90, FY, "Gross revenue retention for FY2026 was 90%, not the 94% presented"),
      pct("logo_churn_pct", 8, FY, "Logo churn in FY2026 was 8%."),
      pct("top5_customer_concentration_pct", 22, FY, "The five largest customers provide 22% of revenue."),
      words("security_certification", "None held; Cyber Essentials applied for in December 2026", "Cedarline holds no security certification. An application for Cyber Essentials was submitted in December 2026."),
    ],
    gaps: [],
  },
  "06-hr-and-payroll-overview.docx": {
    facts: [
      count("employee_count", 38, "people", "Cedarline employs 38 people."),
      words("key_person_dependency", "Only the CEO and the payroll compliance lead understand HMRC filing rules in depth", "Only Hannah Okoro and the payroll compliance lead, Tom Reyes, understand the HMRC filing rules in depth."),
    ],
    gaps: [],
  },
};

type Impacts = Partial<Record<"financial" | "operational" | "legal" | "technology" | "reputation" | "people" | "strategic", number>>;
type Assessment = {
  thesis?: { kind: "RATIONALE" | "OBJECTIVE" | "ASSUMPTION"; title: string; detail: string; measure?: string; quote: string }[];
  findings?: { ref: string; ws: string; kind: "ISSUE" | "GAP" | "STRENGTH"; title: string; detail: string; quote: string }[];
  risks?: { ws: string; title: string; description: string; consequence: string; impacts: Impacts; likelihood: number; urgency: number; mitigation: string; owner: string; finding: string | null; quote: string }[];
  maturity?: { ws: string; level: number; why: string; quote: string }[];
};

export const ASSESSMENT: Record<string, Assessment> = {
  "03-investment-thesis.docx": {
    thesis: [
      { kind: "RATIONALE", title: "Payroll is a legal duty every month", detail: "Employers must run payroll, so the software is hard to replace.", quote: "Payroll is a legal obligation that employers must meet every month, so Cedarline's software is hard to replace." },
      { kind: "RATIONALE", title: "Permanent, independent ownership", detail: "Cedarline would keep running from Norwich.", quote: "We would own Cedarline permanently and let it run independently from Norwich." },
      { kind: "OBJECTIVE", title: "Keep existing customers", detail: "Keep customers through the ownership change.", measure: "Gross revenue retention of at least 92% in FY2028", quote: "Objective 1: keep existing customers through the ownership change, with gross revenue retention of at least 92% in FY2028." },
      { kind: "OBJECTIVE", title: "Move Bureau clients to the current platform", detail: "Every Bureau client on Cedarline Payroll.", measure: "All Bureau clients moved by March 2029", quote: "Objective 2: move every Bureau client onto the current Cedarline Payroll platform by March 2029." },
      { kind: "ASSUMPTION", title: "Adjusted EBITDA is supported", detail: "The £680,000 must be confirmed by due diligence.", quote: "Assumption 1: the adjusted EBITDA of £680,000 is supported by due diligence." },
      { kind: "ASSUMPTION", title: "HMRC recognition continues", detail: "The software must stay recognised for Real Time Information filing.", quote: "Assumption 2: the Company's software keeps its HMRC recognition for Real Time Information filing." },
    ],
  },
  "05-due-diligence-summary.docx": {
    findings: [
      { ref: "F1", ws: "WS02", kind: "ISSUE", title: "Adjusted EBITDA adds back continuing costs", detail: "Reported EBITDA is £578,000; the £102,000 added back is expected to continue.", quote: "The £680,000 in the information memorandum adds back £102,000 of costs that we expect to continue." },
      { ref: "F2", ws: "WS11", kind: "ISSUE", title: "Retention is lower than presented", detail: "Three accountancy firms moved their clients elsewhere.", quote: "Gross revenue retention for FY2026 was 90%, not the 94% presented, because three accountancy firms moved their clients elsewhere." },
      { ref: "F3", ws: "WS07", kind: "GAP", title: "No security certification", detail: "A Cyber Essentials application was submitted in December 2026.", quote: "Cedarline holds no security certification." },
      { ref: "F4", ws: "WS03", kind: "ISSUE", title: "HMRC is reviewing the payroll software's recognition", detail: "The review follows late filings in October 2026.", quote: "HMRC has opened a review of Cedarline Payroll's Real Time Information recognition after late filings in October 2026." },
      { ref: "F5", ws: "WS08", kind: "STRENGTH", title: "Payroll calculations are tested automatically", detail: "Tests run on every release.", quote: "Payroll calculations are covered by automated tests that run on every release." },
    ],
    risks: [
      { ws: "WS03", title: "HMRC withdraws recognition of the payroll software", description: "A review is open after late filings.", consequence: "Customers could not file payroll through Cedarline and would leave.", impacts: { legal: 5, financial: 5, reputation: 5 }, likelihood: 3, urgency: 5, mitigation: "Make continued recognition a condition of completion and review the filing process.", owner: "M&A lead", finding: "F4", quote: "HMRC has opened a review of Cedarline Payroll's Real Time Information recognition" },
      { ws: "WS02", title: "Price is based on overstated profit", description: "Adjusted EBITDA includes £102,000 of continuing costs.", consequence: "The Buyer overpays.", impacts: { financial: 4 }, likelihood: 4, urgency: 4, mitigation: "Price on reported EBITDA of £578,000.", owner: "Finance lead", finding: "F1", quote: "Reported EBITDA for FY2026 was £578,000" },
      { ws: "WS11", title: "Accountancy firms move more clients away", description: "Three firms have already moved their clients.", consequence: "Retention falls further below the thesis target.", impacts: { financial: 3, strategic: 3 }, likelihood: 3, urgency: 3, mitigation: "Agree an account plan for every accountancy firm before completion.", owner: "Commercial lead", finding: "F2", quote: "because three accountancy firms moved their clients elsewhere." },
    ],
    maturity: [
      { ws: "WS03", level: 1, why: "Compliance depends on two people and is not documented.", quote: "compliance depends on two people and is not documented." },
      { ws: "WS08", level: 3, why: "Payroll calculations are tested on every release.", quote: "Payroll calculations are covered by automated tests that run on every release." },
    ],
  },
  "06-hr-and-payroll-overview.docx": {
    findings: [
      { ref: "F1", ws: "WS05", kind: "ISSUE", title: "HMRC filing knowledge sits with two people", detail: "The CEO and the payroll compliance lead.", quote: "Only Hannah Okoro and the payroll compliance lead, Tom Reyes, understand the HMRC filing rules in depth." },
      { ref: "F2", ws: "WS04", kind: "STRENGTH", title: "Employment records are complete", detail: "Signed contracts and right to work checks.", quote: "Every employee has a signed contract, and right to work checks are complete." },
    ],
    risks: [
      { ws: "WS05", title: "Compliance lead leaves", description: "Filing knowledge sits with two people.", consequence: "Filings are late again and HMRC's concerns grow.", impacts: { people: 4, legal: 4, operational: 4 }, likelihood: 3, urgency: 4, mitigation: "Write down the filing process and train a second person.", owner: "Integration Manager", finding: "F1", quote: "the payroll compliance lead, Tom Reyes" },
    ],
    maturity: [{ ws: "WS04", level: 3, why: "Contracts and right to work checks are complete.", quote: "Every employee has a signed contract, and right to work checks are complete." }],
  },
};

export const OBLIGATIONS: Record<string, ObligationAnswer[]> = {
  "04-draft-share-purchase-agreement.docx": [
    { kind: "CONDITION_PRECEDENT", ws: "WS03", title: "HMRC confirms the payroll software stays recognised", detail: "For Real Time Information filing in the 2027-28 tax year.", deadline: "Before Completion", day: -1, owner: "M&A lead", quote: "Completion is conditional on HMRC confirming that Cedarline Payroll remains recognised for Real Time Information filing for the 2027-28 tax year." },
    { kind: "CONDITION_PRECEDENT", ws: "WS01", title: "Investor releases its security over the shares", detail: "Fenmoor Growth Partners must release its security.", deadline: "Before Completion", day: -1, owner: "Legal lead", quote: "Completion is conditional on Fenmoor Growth Partners LP releasing its security over the Company's shares." },
    { kind: "PRE_CLOSE", ws: "WS10", title: "No price changes without the Buyer's consent", detail: "Applies between signing and completion.", deadline: "Between signing and Completion", day: null, owner: "Integration Manager", quote: "Between signing and Completion the Sellers shall procure that the Company does not change any customer price without the Buyer's prior written consent." },
    { kind: "POST_CLOSE", ws: "WS07", title: "Hold a current Cyber Essentials certificate", detail: "The Company holds no certification today.", deadline: "Within 60 days after Completion", day: 60, owner: "CTO", quote: "Within 60 days after Completion the Buyer shall procure that the Company holds a current Cyber Essentials certificate." },
    { kind: "COMMITMENT", ws: "WS04", title: "No redundancies for six months", detail: "The Buyer must not make employees redundant in this period.", deadline: "First 6 months after Completion", day: 180, owner: "HR lead", quote: "The Buyer shall ensure that no employee is made redundant in the first 6 months after Completion." },
  ],
};

/** What the board note and the final letter record. A person enters these as deal stages; no AI reads them. */
export const LIFECYCLE = {
  onHold: { date: "2027-02-02", note: "Investment committee paused the deal until HMRC completes its review", quote: "On 2 February 2027 the investment committee put Project Cedar on hold" },
  abandoned: { date: "2027-03-12", note: "Negotiations ended: HMRC review still open and no agreement on price", quote: "On 12 March 2027 the Buyer ended negotiations for the acquisition of the Company." },
};

/** Fields where the documents disagree once all of them have been read. */
export const CONFLICTS = [
  { field: "employee_count", label: "Employees", values: "41 (02) or 38 (06)", answer: "38 employees. 41 includes three contractors." },
  { field: "ebitda", label: "EBITDA, FY2026", values: "£680,000 adjusted (02) or £578,000 reported (05)", answer: "£578,000 reported; the add-backs are costs that continue." },
  { field: "ebitda_margin_pct", label: "EBITDA margin, FY2026", values: "20% (02) or 17% (05)", answer: "17% on reported EBITDA." },
  { field: "grr_pct", label: "Gross revenue retention, FY2026", values: "94% (02) or 90% (05)", answer: "90%. Three accountancy firms left." },
];
export const MISSING_FROM_IM = ["gross_profit", "logo_churn_pct", "top5_customer_concentration_pct", "security_certification"];
