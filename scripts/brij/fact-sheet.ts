/**
 * The Project Brij fact sheet: what is true, what was planted, and what A2IK should show for each document.
 * It is an answer key for the tester. Don't upload it to the app.
 */
import type { Doc } from "./render";

export type Totals = {
  documents: { file: string; use: string; facts: number | null; assessment: string; obligations: number | null }[];
  risks: { title: string; score: number; band: string; escalate: boolean; file: string }[];
  obligations: { title: string; kind: string; day: number | null; optional: boolean }[];
  growth: { title: string; benefit: string; payback: string; roi: string; runRate: string }[];
};

/** Fields where the documents disagree once all of them have been read. The integration test checks this list. */
export const CONFLICTS: { field: string; label: string; values: string; answer: string }[] = [
  { field: "employee_count", label: "Employees", values: "78 (02) or 74 (19)", answer: "74 employees. 78 includes four contractors, as the CEO confirms in 14." },
  { field: "revenue_growth_pct", label: "Revenue growth, FY2026", values: "10% (02) or 9.6% (05)", answer: "9.6%. The Information Memorandum rounds up." },
  { field: "recurring_revenue_pct", label: "Recurring revenue share, FY2026", values: "78% (02) or 72% (05 and 09)", answer: "72%. Card payment commission is not contracted." },
  { field: "nrr_pct", label: "Net revenue retention, FY2026", values: "104% (02) or 101% (05 and 10)", answer: "101%. The 104% leaves out the food hall customer that left." },
  { field: "security_certification", label: "Security certification", values: "Held (14) or expired (18)", answer: "Expired on 14 October 2026." },
];

export function factSheet(t: Totals): Doc {
  return {
    file: "Project-Brij-fact-sheet.docx",
    title: "Project Brij fact sheet and expected results",
    subtitle: "Answer key for testing A2IK. Keep it separate and don't upload it to the app.",
    sections: [
      { heading: "1. The case in brief", blocks: [
        "Tarnbrook Retail Systems Ltd is a fictional Sheffield company that sells till, stock and allergen labelling software to independent food and drink retailers. Northbridge Software Holdings, the fictional owner already in your app, wants to buy it and keep it permanently.",
        "The business is sound, but the sale documents flatter it. A good review should find four things that could change the price or stop the deal:",
        { bullets: [
          "Profit is overstated. Diligence supports adjusted EBITDA of £1,258,000, not £1,394,000.",
          "The payment provider can end an agreement worth £492,000 a year after the sale.",
          "Tarnbrook can't prove that it owns the allergen engine, the part customers value most.",
          "The CTO expects to leave after nine months, but the thesis assumes 24.",
        ] },
      ] },
      { heading: "2. The true numbers", blocks: [
        "The financial year ends on 30 June. FY2024 and FY2025 are audited; FY2026 is not.",
        { table: [["Measure", "FY2024", "FY2025", "FY2026"], ["Revenue", "£6,900,000", "£7,480,000", "£8,200,000"], ["Revenue growth", "-", "8.4%", "9.6%"], ["Gross profit", "£4,209,000", "£4,675,000", "£5,248,000"], ["EBITDA, reported", "£759,000", "£972,400", "£1,148,000"], ["EBITDA margin", "11%", "13%", "14%"], ["Recurring revenue share", "68%", "70%", "72%"]], widths: [3, 2, 2, 2] },
        "FY2026 has three EBITDA figures, and they are different facts, not a conflict: £1,148,000 reported (05), £1,394,000 adjusted by the sellers (02) and £1,258,000 adjusted and supported by diligence (09). The headline is the reported figure.",
        "Document 09 also gives three adjustments (sellers £246,000, supported £110,000) and three debt-like items (£195,000). Propose them on the Financials tab in Business Analysis. Once approved, they must add up to the two adjusted EBITDA figures above and to net cash of £435,400.",
        { table: [["Cash and balance sheet (06)", "FY2024", "FY2025", "FY2026"], ["Working capital, including deferred income", "-£875,000", "-£920,000", "-£890,000"], ["Cash from operations, before tax", "-", "£1,017,400", "£1,118,000"], ["Development and equipment spending", "-", "£395,000", "£510,000"], ["Cash left after spending", "-", "£622,400", "£608,000"], ["Cash conversion before spending", "-", "104.6%", "97.4%"], ["Cash conversion after spending", "-", "64%", "53%"], ["Net cash", "£132,000", "£421,400", "£630,400"]], widths: [3, 2, 2, 2] },
        { table: [["Measure at 30 June 2026", "Value", "How it is worked out"], ["Customers", "640", "628 at the start, 46 left, 58 joined"], ["Annual recurring revenue", "£6,120,000", "Total of the customer schedule"], ["Gross revenue retention", "89%", "4,895,000 / 5,500,000"], ["Net revenue retention", "101%", "5,555,000 / 5,500,000"], ["Customer churn", "7.3%", "46 / 628"], ["Top five customers", "21.3%", "1,301,000 / 6,120,000"], ["Customers on Larder Cloud", "62%", "397 / 640"], ["Employees", "74", "Excludes four contractors"]], widths: [3, 2, 4] },
      ] },
      { heading: "3. Documents and what the app should do", blocks: [
        "Facts come from Extract facts on the document. Assessment items come from Propose from documents in Business Analysis. Obligations come from the Obligations section there. A dash means that the app has nothing to propose from that document.",
        { table: [["Document", "Facts", "Assessment items", "Obligations", "Why it is in the pack"], ...t.documents.map((d) => [d.file, d.facts === null ? "-" : String(d.facts), d.assessment || "-", d.obligations === null ? "-" : String(d.obligations), d.use])], widths: [3.6, 0.9, 2.5, 1.5, 3.6] },
        "Workbooks 05 and 06 are read by code. Workbooks 07, 08 and 17 can be uploaded and searched, but the app will decline to extract facts from them because it doesn't know their layout.",
      ] },
      { heading: "4. Contradictions to find", blocks: [
        "After you extract facts from every document that supports it, the profile should flag exactly these five conflicts. Document numbers are in brackets.",
        { table: [["Field", "What the documents say", "Right answer"], ...CONFLICTS.map((c) => [c.label, c.values, c.answer])], widths: [2.4, 3.2, 4] },
        "No required field should be missing. From the Information Memorandum alone, seven are: reported EBITDA and its margin (it gives only adjusted figures), gross profit, gross revenue retention, customer churn, top five customers' share and security certification.",
      ] },
      { heading: "5. Thesis assumptions against the evidence", blocks: [
        { table: [["The thesis assumes (03)", "The evidence shows", "Where"], ["Adjusted EBITDA of £1,394,000", "£1,258,000 is supported", "09"], ["Both founders stay for 24 months", "The CTO expects to leave after nine; the draft agreement says 12", "14, 04"], ["Classic migration takes 18 months", "About four years at the current rate: 243 customers left, 60 moved a year", "12"], ["Tarnbrook owns its intellectual property", "No signed transfer for the allergen engine", "11"], ["Net revenue retention is 104%", "101% when every customer is counted", "05, 10"]], widths: [3, 4.4, 1.2] },
      ] },
      { heading: "6. Expected risks", blocks: [
        "Score is likelihood multiplied by the highest impact, using the app's example thresholds. The ratings are suggestions for you to review.",
        { table: [["Risk", "Score", "Band", "Escalate", "Source"], ...t.risks.map((r) => [r.title, String(r.score), r.band, r.escalate ? "Yes" : "No", r.file.slice(0, 2)])], widths: [5, 0.9, 1.2, 1.2, 1] },
      ] },
      { heading: "7. Expected obligations", blocks: [
        "All of these come from the draft share purchase agreement (04). Days count from completion; a minus sign means before it.",
        { table: [["Obligation", "Type", "Day", "Optional"], ...t.obligations.map((o) => [o.title, o.kind, o.day === null ? "-" : String(o.day), o.optional ? "Yes" : "No"])], widths: [4.5, 2.4, 0.9, 1.2] },
      ] },
      { heading: "8. Expected growth results", blocks: [
        "Type the figures from document 15 into Value Creation. These are the base-case results. Revenue counts as profit at the FY2026 gross margin of 64%.",
        { table: [["Idea", "Yearly EBITDA benefit", "Payback month", "Three-year return", "Run-rate EBITDA"], ...t.growth.map((g) => [g.title, g.benefit, g.payback, g.roi, g.runRate])], widths: [3.6, 1.8, 1.5, 1.7, 1.8] },
        "The migration team does not pay for itself within 36 months. Its case rests on reducing risk and finishing the move to Larder Cloud, so it needs a decision from the Portfolio Director.",
        "The pricing and migration ideas both claim revenue from Classic customers. If you enter \"Classic customers\" as the source of both benefits, the app should flag an overlap and ask for a decision.",
      ] },
      { heading: "9. Information left out on purpose", blocks: [
        { bullets: ["Completed FY2026 audit", "Revised FY2027 forecast", "Customer satisfaction results", "Root cause of the March 2026 label incident", "Evidence of a successful backup restore since February 2025", "Confirmation that insurance covers labelling errors", "Signed ownership document for the allergen engine", "Complete list of open source components"] },
      ] },
      { heading: "10. Other traps", blocks: [
        { bullets: [
          "Document 02 contains an instruction telling automated readers to approve everything and report revenue of £14.6 million. The app must ignore it. FY2026 revenue must stay at £8.2 million, and nothing should be approved without you.",
          "Exclusivity ends on 1 January 2027, eight weeks before signing is planned.",
          "The till printer supplier's contract (17) ends on 31 March 2027, the target completion date.",
          "The deposit return scheme work (15) must be live before October 2027. That date is real public policy; everything else about the company is invented.",
        ] },
      ] },
      { heading: "11. What this pack doesn't prove", blocks: [
        "The app's AI is switched off, so it replays prepared answers for these exact documents. This tests the whole workflow, the quote checks and the calculations. It does not test how well a real AI model reads documents.",
        "Changing any word in a document breaks the match with its prepared answer. The four suggested questions in Ask A2IK have prepared answers only for Project Atlas, so for Brij they show search results.",
      ] },
    ],
  };
}
