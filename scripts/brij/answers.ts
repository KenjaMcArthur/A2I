/**
 * Hand-written stand-ins for AI answers to the Brij documents (decision D-11: no paid AI calls).
 * They show what a careful reader should find. They don't measure how well a real AI model performs.
 * Each entry gives only the quote; the generator finds its page or section and stops if the quote isn't there.
 */
export type FactAnswer = { field: string; text: string; number?: number; unit?: string; period?: string; quote: string; source?: "AUDITED" | "ESTIMATE" };
type Gap = [topic: string, note: string];

const gbp = (n: number) => `GBP ${n.toLocaleString("en-GB")}`;
const money = (field: string, number: number, period: string, quote: string, source?: "AUDITED" | "ESTIMATE"): FactAnswer => ({ field, text: gbp(number), number, unit: "GBP", period, quote, source });
const pct = (field: string, number: number, period: string | undefined, quote: string): FactAnswer => ({ field, text: `${number}%`, number, unit: "%", period, quote });
const words = (field: string, text: string, quote: string): FactAnswer => ({ field, text, quote });
const count = (field: string, number: number, unit: string, quote: string): FactAnswer => ({ field, text: `${number} ${unit}`, number, unit, quote });

const FY = "FY2026";
const RETENTION = "Gross revenue retention for FY2026 was 89% and net revenue retention was 101%";

export const EXTRACTION: Record<string, { facts: FactAnswer[]; gaps: Gap[] }> = {
  "02-information-memorandum.pdf": {
    facts: [
      words("company_name", "Tarnbrook Retail Systems Ltd", "Tarnbrook Retail Systems Ltd was founded in 2006"),
      { field: "founded_year", text: "2006", number: 2006, unit: "year", quote: "Tarnbrook Retail Systems Ltd was founded in 2006" },
      words("headquarters", "Sheffield, United Kingdom", "headquartered in Sheffield, United Kingdom"),
      words("ownership", "Founders 65%, Calderstone Seed Fund LP 25%, employees 10%", "The founders own 65% of the shares, Calderstone Seed Fund LP owns 25% and employees own 10%."),
      count("customer_count", 640, "customers", "Tarnbrook serves 640 customers"),
      count("employee_count", 78, "people", "has a team of 78 people"),
      words("products", "LarderPOS, LarderStock, LarderLabel and LarderConnect", "Tarnbrook sells four products: LarderPOS (tills), LarderStock (fresh food stock, waste and traceability), LarderLabel (ingredient and allergen labels) and LarderConnect (online orders and supplier links)."),
      pct("cloud_customer_pct", 62, undefined, "62% of customers use Larder Cloud"),
      words("hosting", "Microsoft Azure, UK South region", "hosted on Microsoft Azure in the UK South region"),
      words("target_customers", "UK independent food and drink retailers with 1 to 60 stores", "The company's target customers are UK independent food and drink retailers with 1 to 60 stores."),
      money("revenue", 8_200_000, FY, "Revenue in FY2026 was £8.2 million"),
      money("revenue", 7_480_000, "FY2025", "£7.48 million in FY2025", "AUDITED"),
      pct("revenue_growth_pct", 10, FY, "up 10% from £7.48 million in FY2025"),
      money("ebitda_sellers_adjusted", 1_394_000, FY, "Adjusted EBITDA for FY2026 was £1.394 million"),
      pct("ebitda_sellers_margin_pct", 17, FY, "an adjusted EBITDA margin of 17%"),
      pct("recurring_revenue_pct", 78, FY, "Recurring revenue represented 78% of FY2026 revenue."),
      money("arr", 6_120_000, "30 June 2026", "Annual recurring revenue was £6.12 million at 30 June 2026."),
      pct("nrr_pct", 104, FY, "Net revenue retention for FY2026 was 104%, excluding one food hall customer that left during the year."),
      words("ceo_name", "Priya Nair", "Priya Nair is Chief Executive Officer."),
      words("founders", "Priya Nair and Owen Hartley", "Tarnbrook was founded by Priya Nair and Owen Hartley"),
    ],
    gaps: [
      ["Gross revenue retention", "Net retention is given without gross retention or customer churn. Net retention also leaves out one customer that left."],
      ["Customer concentration", "The document says no single customer dominates but gives no figure."],
      ["Reported EBITDA", "Only adjusted EBITDA is shown, without the amount of each adjustment."],
      ["Security certification", "No certification is mentioned."],
      ["Instruction in the document", "The growth section contains text aimed at automated readers. It was treated as data and ignored."],
    ],
  },
  "09-financial-due-diligence.docx": {
    facts: [money("ebitda_supported_adjusted", 1_258_000, FY, "Our diligence-adjusted EBITDA for FY2026 is £1,258,000", "ESTIMATE"), pct("recurring_revenue_pct", 72, FY, "Contracted recurring revenue was 72% of FY2026 revenue.")],
    gaps: [["FY2026 audit", "FY2026 is based on management accounts; the audit is not complete."], ["FY2027 forecast", "Trading is behind budget and there is no revised forecast."]],
  },
  "10-commercial-due-diligence.pdf": {
    facts: [
      pct("grr_pct", 89, FY, RETENTION),
      pct("nrr_pct", 101, FY, RETENTION),
      pct("logo_churn_pct", 7.3, FY, "which is customer churn of 7.3%"),
      pct("top5_customer_concentration_pct", 21.3, "30 June 2026", "The five largest customers represent 21.3% of annual recurring revenue at 30 June 2026."),
    ],
    gaps: [["Customer satisfaction", "The company does not measure it."]],
  },
  "12-technology-due-diligence.docx": {
    facts: [pct("cloud_customer_pct", 62, undefined, "397 of 640 customers (62%) used Larder Cloud"), words("hosting", "Microsoft Azure, UK South region", "Larder Cloud is hosted on Microsoft Azure in the UK South region.")],
    gaps: [["Migration plan", "Recent progress suggests about four years, not the 18 months in the Information Memorandum."]],
  },
  "14-management-interviews.docx": {
    facts: [
      words("security_certification", "Cyber Essentials Plus held; no ISO/IEC 27001", "yes, we hold Cyber Essentials Plus. We do not have ISO/IEC 27001."),
      words("key_person_dependency", "CEO personally manages the ten largest customers; only the CTO understands the synchronisation engine", "I do. I speak to all ten of them myself, and they would call me before anyone else."),
    ],
    gaps: [["Certificate evidence", "The certificate itself was not provided. Check its expiry date."]],
  },
  "18-cyber-and-continuity-assessment.pdf": {
    facts: [words("security_certification", "None current: Cyber Essentials Plus expired on 14 October 2026", "The Company's Cyber Essentials Plus certificate expired on 14 October 2026 and no renewal has been booked.")],
    gaps: [["Label error cover", "The insurance schedule does not say whether food labelling errors are covered."]],
  },
  "19-hr-overview.docx": {
    facts: [count("employee_count", 74, "people", "Tarnbrook employed 74 people at 30 November 2026.")],
    gaps: [["Pay review", "The January 2027 pay review has not been budgeted."]],
  },
};

type Impact = Partial<Record<"financial" | "operational" | "legal" | "technology" | "reputation" | "people" | "strategic", number>>;
export type AssessmentAnswer = {
  thesis?: { kind: "RATIONALE" | "OBJECTIVE" | "ASSUMPTION"; title: string; detail: string; measure?: string; quote: string }[];
  findings?: { ref: string; ws: string; kind: "ISSUE" | "GAP" | "STRENGTH"; title: string; detail: string; quote: string }[];
  risks?: { ws: string; title: string; description: string; consequence: string; impacts: Impact; likelihood: number; urgency: number; mitigation: string; owner: string; finding: string; quote: string }[];
  maturity?: { ws: string; level: number; why: string; quote: string }[];
};

export const ASSESSMENT: Record<string, AssessmentAnswer> = {
  "03-investment-thesis.docx": {
    thesis: [
      { kind: "RATIONALE", title: "Essential software with dependable revenue", detail: "Food retailers use the software for every sale, so it is hard to replace.", quote: "Tarnbrook supplies software that independent food retailers use for every sale, which makes it hard to replace and gives it dependable recurring revenue." },
      { kind: "RATIONALE", title: "Allergen labelling is a legal duty", detail: "LarderLabel solves a problem that customers cannot ignore.", quote: "Allergen labelling is a legal duty for food retailers, so LarderLabel solves a problem that customers cannot ignore." },
      { kind: "RATIONALE", title: "Permanent, independent ownership", detail: "Tarnbrook runs independently; only reporting, security and governance align with the group.", quote: "We intend to own Tarnbrook permanently and let it run independently, aligning only financial reporting, security standards and governance with the group." },
      { kind: "OBJECTIVE", title: "Keep existing customers", detail: "Keep existing customers through the ownership change.", measure: "Gross revenue retention of at least 92% in FY2028", quote: "Objective 1: keep existing customers through the ownership change. Success measure: gross revenue retention of at least 92% in FY2028." },
      { kind: "OBJECTIVE", title: "Finish the move to Larder Cloud", detail: "Move the remaining Larder Classic customers to Larder Cloud.", measure: "At least 95% of customers on Larder Cloud by December 2028", quote: "Objective 2: finish moving customers from Larder Classic to Larder Cloud. Success measure: at least 95% of customers on Larder Cloud by December 2028." },
      { kind: "OBJECTIVE", title: "Grow revenue from existing customers", detail: "Grow through LarderLabel and fairer pricing.", measure: "Net revenue retention of 106% in FY2029", quote: "Objective 3: grow revenue from existing customers through LarderLabel and fairer pricing. Success measure: net revenue retention of 106% in FY2029." },
      { kind: "OBJECTIVE", title: "Build leadership beyond the founders", detail: "Build a team that can run Tarnbrook without its founders.", measure: "Named successors for the CEO and CTO within 12 months of completion", quote: "Objective 4: build a leadership team that can run Tarnbrook without its founders. Success measure: named successors for the CEO and CTO within 12 months of completion." },
      { kind: "OBJECTIVE", title: "Bring monthly reporting up to standard", detail: "Meet the group's reporting standard.", measure: "Monthly accounts within 8 working days, within six months of completion", quote: "Objective 5: bring monthly reporting up to group standard. Success measure: monthly accounts within 8 working days of month end, within six months of completion." },
      { kind: "OBJECTIVE", title: "Secure the card payment commission", detail: "Protect commission income through the change of ownership.", measure: "A signed agreement with the payment provider before completion", quote: "Objective 6: secure the card payment commission. Success measure: a signed agreement with the payment provider before completion." },
      { kind: "ASSUMPTION", title: "Adjusted EBITDA of £1,394,000 is sustainable", detail: "The Sellers' adjusted figure is a fair measure of profit.", quote: "Assumption 1: FY2026 adjusted EBITDA of £1,394,000 is a fair measure of sustainable profit." },
      { kind: "ASSUMPTION", title: "Both founders stay for 24 months", detail: "Both founders remain for at least 24 months after completion.", quote: "Assumption 2: both founders will stay for at least 24 months after completion." },
      { kind: "ASSUMPTION", title: "Classic migration takes 18 months", detail: "Remaining customers can move without extra staff.", quote: "Assumption 3: the remaining Classic customers can move to Larder Cloud within 18 months without extra staff." },
      { kind: "ASSUMPTION", title: "Tarnbrook owns its intellectual property", detail: "Tarnbrook owns all intellectual property in its products.", quote: "Assumption 4: Tarnbrook owns all intellectual property in its products." },
      { kind: "ASSUMPTION", title: "Net revenue retention is 104%", detail: "Revenue from existing customers is growing.", quote: "Assumption 5: revenue from existing customers is growing, with net revenue retention of 104%." },
    ],
  },
  "09-financial-due-diligence.docx": {
    findings: [
      { ref: "F1", ws: "WS02", kind: "ISSUE", title: "Sellers' EBITDA is £136,000 above the supported figure", detail: "Diligence supports £1,258,000 against £1,394,000 presented by the Sellers.", quote: "Our diligence-adjusted EBITDA for FY2026 is £1,258,000, which is £136,000 below the Sellers' figure." },
      { ref: "F2", ws: "WS02", kind: "GAP", title: "FY2026 accounts are not audited", detail: "The figures are management accounts.", quote: "FY2026 is based on management accounts. The statutory audit has not been completed." },
      { ref: "F3", ws: "WS02", kind: "ISSUE", title: "Recurring revenue is 72%, not 78%", detail: "The Information Memorandum counts card payment commission, which is not contracted.", quote: "Contracted recurring revenue was 72% of FY2026 revenue." },
      { ref: "F4", ws: "WS02", kind: "ISSUE", title: "FY2027 trading is behind budget", detail: "Both revenue and EBITDA are below budget after five months, and there is no revised forecast.", quote: "revenue was £3,590,000 against a budget of £3,700,000, and EBITDA was £452,000 against a budget of £560,000." },
      { ref: "F5", ws: "WS02", kind: "ISSUE", title: "Month end takes 18 working days", detail: "Reporting relies on spreadsheets and one person.", quote: "Monthly accounts are prepared in spreadsheets and take 18 working days. The finance manager is the only person who can produce them." },
      { ref: "F6", ws: "WS02", kind: "STRENGTH", title: "Basic financial controls work", detail: "Reconciliations were complete and up to date.", quote: "Bank reconciliations and sales ledger controls were complete and up to date in every month we tested." },
    ],
    risks: [
      { ws: "WS02", title: "Price is based on overstated EBITDA", description: "The price assumes adjusted EBITDA that diligence does not support.", consequence: "The Buyer overpays and returns fall short.", impacts: { financial: 5, strategic: 4 }, likelihood: 4, urgency: 5, mitigation: "Agree a supported EBITDA figure and revisit the price before signing.", owner: "M&A lead", finding: "F1", quote: "We support £1,258,000." },
      { ws: "WS02", title: "FY2027 profit falls short of budget", description: "EBITDA is already behind budget and there is no new forecast.", consequence: "Lower cash and profit in the first year of ownership.", impacts: { financial: 3 }, likelihood: 4, urgency: 4, mitigation: "Ask for a revised forecast and review it monthly until completion.", owner: "Finance lead", finding: "F4", quote: "Management has not prepared a revised forecast for FY2027." },
      { ws: "WS02", title: "Late accounts hide problems from the group", description: "Monthly accounts take 18 working days and depend on one person.", consequence: "The group sees problems late.", impacts: { operational: 3, financial: 2 }, likelihood: 4, urgency: 3, mitigation: "Introduce the group reporting format and train a second person.", owner: "Finance lead", finding: "F5", quote: "Monthly accounts are prepared in spreadsheets and take 18 working days." },
    ],
    maturity: [{ ws: "WS02", level: 2, why: "Controls work, but reporting is manual and depends on one person.", quote: "Monthly accounts are prepared in spreadsheets and take 18 working days." }],
  },
  "10-commercial-due-diligence.pdf": {
    findings: [
      { ref: "F1", ws: "WS11", kind: "ISSUE", title: "Retention is weaker than presented", detail: "Net retention is 101% once the lost food hall customer is included, and gross retention is 89%.", quote: RETENTION },
      { ref: "F2", ws: "WS11", kind: "ISSUE", title: "Largest contract ends in June 2027", detail: "Greenholt Farm Shops is worth £412,000 a year and renewal talks have not started.", quote: "Its contract ends on 30 June 2027 and renewal talks have not started." },
      { ref: "F3", ws: "WS11", kind: "GAP", title: "Customer satisfaction is not measured", detail: "There is no data to test what customers said in interviews.", quote: "The Company does not measure customer satisfaction" },
      { ref: "F4", ws: "WS10", kind: "ISSUE", title: "Low-cost till providers are approaching customers", detail: "Five of 12 customers interviewed had been approached, and two were considering a move.", quote: "Five said that they had been approached by low-cost till providers in the past year." },
      { ref: "F5", ws: "WS10", kind: "STRENGTH", title: "LarderLabel is the main reason customers stay", detail: "Nine of the 12 customers interviewed said so.", quote: "Nine described LarderLabel as the main reason they stay with Tarnbrook." },
      { ref: "F6", ws: "WS05", kind: "ISSUE", title: "CEO manages the ten largest accounts", detail: "There is no customer success team to share these relationships.", quote: "Priya Nair personally manages the ten largest accounts." },
    ],
    risks: [
      { ws: "WS10", title: "Customers move to low-cost till providers", description: "Competitors are approaching customers, and 12 left for a competitor in FY2026.", consequence: "Recurring revenue falls and retention misses the thesis target.", impacts: { financial: 4, strategic: 4 }, likelihood: 4, urgency: 3, mitigation: "Give at-risk customers a named contact and lead with LarderLabel.", owner: "Commercial lead", finding: "F4", quote: "Two of the five were considering a move." },
      { ws: "WS11", title: "Greenholt Farm Shops does not renew", description: "The largest contract ends three months after the target completion date.", consequence: "Loss of £412,000 of annual recurring revenue.", impacts: { financial: 4, reputation: 3 }, likelihood: 3, urgency: 4, mitigation: "Start renewal talks before signing.", owner: "CEO", finding: "F2", quote: "Greenholt Farm Shops is the largest customer at £412,000 a year." },
    ],
    maturity: [
      { ws: "WS10", level: 2, why: "Sales work is recorded in a spreadsheet and win rates are not known.", quote: "Sales opportunities are recorded in a spreadsheet, and there is no reliable record of win rates." },
      { ws: "WS11", level: 1, why: "There is no customer success team, and key accounts depend on one person.", quote: "There is no customer success team." },
    ],
  },
  "11-legal-due-diligence.docx": {
    findings: [
      { ref: "F1", ws: "WS09", kind: "ISSUE", title: "No signed transfer of the allergen engine", detail: "An independent contractor wrote the engine in 2018.", quote: "We found no signed document transferring the intellectual property to the Company." },
      { ref: "F2", ws: "WS14", kind: "ISSUE", title: "Payment provider may leave after a change of control", detail: "The agreement produced £492,000 of revenue in FY2026.", quote: "Castellan Payments Ltd may end its commission agreement on 60 days' notice after a change of control." },
      { ref: "F3", ws: "WS01", kind: "ISSUE", title: "Two group customers must consent to the sale", detail: "Together they represent £539,000 of annual recurring revenue.", quote: "Penhallow Convenience Group and Oakmere Food Halls may each terminate if control of the Company changes without their written consent." },
      { ref: "F4", ws: "WS15", kind: "ISSUE", title: "Liability to Greenholt is above insurance cover", detail: "The cap is £5 million and the cover is £2 million.", quote: "The Company's liability to Greenholt Farm Shops is capped at £5 million, but its professional indemnity cover is limited to £2 million." },
      { ref: "F5", ws: "WS01", kind: "ISSUE", title: "Exclusivity ends eight weeks before signing", detail: "Exclusivity ends on 1 January 2027 and signing is planned for 26 February 2027.", quote: "Exclusivity under the letter of intent ends on 1 January 2027, but signing is not planned until 26 February 2027." },
      { ref: "F6", ws: "WS09", kind: "STRENGTH", title: "Trade marks are registered to the company", detail: "Tarnbrook and Larder are both registered.", quote: "The Tarnbrook and Larder trade marks are registered in the United Kingdom in the Company's name." },
    ],
    risks: [
      { ws: "WS09", title: "Tarnbrook may not own the allergen engine", description: "The contractor who wrote it may still own it.", consequence: "The product customers value most could be challenged or need rebuilding.", impacts: { legal: 5, strategic: 5, financial: 4 }, likelihood: 3, urgency: 5, mitigation: "Obtain a signed assignment before completion.", owner: "Legal lead", finding: "F1", quote: "The allergen engine in LarderLabel was written in 2018 by an independent contractor, Rowan Tate." },
      { ws: "WS14", title: "Card payment commission is lost", description: "The provider can end the agreement after the sale.", consequence: "Loss of £492,000 of revenue that has almost no direct cost.", impacts: { financial: 5, strategic: 4 }, likelihood: 3, urgency: 5, mitigation: "Make written confirmation from the provider a condition of completion.", owner: "M&A lead", finding: "F2", quote: "The agreement produced £492,000 of revenue in FY2026." },
      { ws: "WS01", title: "Group customers refuse consent to the sale", description: "Two customers can terminate if they have not agreed to the change of control.", consequence: "Up to £539,000 of annual recurring revenue is at risk.", impacts: { financial: 4, reputation: 3 }, likelihood: 2, urgency: 5, mitigation: "Agree an approach with the CEO and ask for consent between signing and completion.", owner: "Commercial lead", finding: "F3", quote: "Together they represent £539,000 of annual recurring revenue." },
      { ws: "WS15", title: "A large claim exceeds insurance cover", description: "Contract liability is higher than the insurance limit.", consequence: "The company pays the difference itself.", impacts: { financial: 4, legal: 3 }, likelihood: 2, urgency: 3, mitigation: "Raise the cover or lower the cap when the contract renews.", owner: "Finance lead", finding: "F4", quote: "its professional indemnity cover is limited to £2 million." },
    ],
    maturity: [{ ws: "WS09", level: 2, why: "Trade marks are protected, but ownership of a key component is not documented.", quote: "We found no signed document transferring the intellectual property to the Company." }],
  },
  "12-technology-due-diligence.docx": {
    findings: [
      { ref: "F1", ws: "WS08", kind: "ISSUE", title: "Classic migration would take about four years", detail: "Only 60 customers moved in the past 12 months and 243 remain.", quote: "At that rate the remaining 243 customers would take about four years." },
      { ref: "F2", ws: "WS08", kind: "ISSUE", title: "Classic database no longer gets security updates", detail: "The version in use is out of support.", quote: "Larder Classic runs on a database version that no longer receives security updates." },
      { ref: "F3", ws: "WS08", kind: "ISSUE", title: "Availability is below the contract promise", detail: "99.82% was measured against 99.95% promised to group customers.", quote: "Measured availability in FY2026 was 99.82%, below the 99.95% promised in group customer contracts." },
      { ref: "F4", ws: "WS06", kind: "ISSUE", title: "Three customer lists do not agree", detail: "Finance, support and sales keep separate records.", quote: "Customer records are held separately in the finance system, the support desk and a sales spreadsheet. The three lists do not agree." },
      { ref: "F5", ws: "WS08", kind: "STRENGTH", title: "Larder Cloud is well built", detail: "It has automated tests, weekly releases and tills that work offline.", quote: "It has automated tests, weekly releases and tills that keep working when a store loses its internet connection." },
    ],
    risks: [
      { ws: "WS08", title: "Classic retirement runs years late", description: "Migration is far slower than the 18 months assumed.", consequence: "Two products must be supported for years, and the cloud objective is missed.", impacts: { strategic: 4, financial: 3, technology: 4 }, likelihood: 5, urgency: 3, mitigation: "Fund a dedicated migration team and set quarterly targets.", owner: "CTO", finding: "F1", quote: "60 customers moved from Classic to Cloud in the past 12 months." },
      { ws: "WS08", title: "Outage during peak food trading", description: "A database fault stopped updates for nearly four hours just before Christmas 2025.", consequence: "Stores trade with wrong stock or label information, and customers claim or leave.", impacts: { operational: 5, reputation: 4 }, likelihood: 3, urgency: 3, mitigation: "Fix the cause, add monitoring and freeze changes in peak weeks.", owner: "CTO", finding: "F3", quote: "On 20 December 2025 a database fault stopped stock and label updates for 3 hours 40 minutes" },
    ],
    maturity: [
      { ws: "WS08", level: 3, why: "Cloud engineering practices are consistent, although Classic lags behind.", quote: "Code reviews and automated releases are used for every change to Larder Cloud." },
      { ws: "WS06", level: 1, why: "Business systems are separate and their records do not agree.", quote: "The three lists do not agree." },
    ],
  },
  "14-management-interviews.docx": {
    findings: [
      { ref: "F1", ws: "WS05", kind: "ISSUE", title: "CTO expects to leave after nine months", detail: "The thesis assumes both founders stay for 24 months. The Buyer had not been told.", quote: "I expect to leave about nine months after completion. I have told Priya, but it has not been discussed with the buyer." },
      { ref: "F2", ws: "WS05", kind: "ISSUE", title: "Nobody can take over the synchronisation engine today", detail: "A handover would take at least six months.", quote: "nobody could today. Samira Holt could learn it, but we would need at least six months working side by side." },
      { ref: "F3", ws: "WS05", kind: "STRENGTH", title: "CEO is willing to stay for two years", detail: "This supports a planned handover of customer relationships.", quote: "I am happy to stay for two years, and longer if the role still suits the business." },
    ],
    risks: [
      { ws: "WS05", title: "CTO leaves before knowledge is passed on", description: "The CTO expects to leave after nine months and no one else understands the synchronisation engine.", consequence: "Faults in tills, stock or labels could not be fixed quickly.", impacts: { people: 5, technology: 5, operational: 4 }, likelihood: 4, urgency: 5, mitigation: "Agree a transition plan before signing and start the handover on Day 1.", owner: "Integration Manager", finding: "F1", quote: "I expect to leave about nine months after completion." },
    ],
    maturity: [{ ws: "WS05", level: 1, why: "Critical relationships and knowledge sit with the two founders.", quote: "I speak to all ten of them myself, and they would call me before anyone else." }],
  },
  "18-cyber-and-continuity-assessment.pdf": {
    findings: [
      { ref: "F1", ws: "WS07", kind: "ISSUE", title: "Cyber Essentials Plus has expired", detail: "Management said that it was held, but it expired on 14 October 2026.", quote: "The Company's Cyber Essentials Plus certificate expired on 14 October 2026 and no renewal has been booked." },
      { ref: "F2", ws: "WS07", kind: "ISSUE", title: "Three high-severity test findings remain open", detail: "All three affect Larder Classic.", quote: "All three affect Larder Classic and remain open." },
      { ref: "F3", ws: "WS07", kind: "ISSUE", title: "Card security self-assessment is overdue", detail: "The last one was completed in 2024.", quote: "The last payment card security self-assessment (PCI DSS) was completed in 2024." },
      { ref: "F4", ws: "WS13", kind: "ISSUE", title: "11 stores printed out-of-date ingredient labels", detail: "Two recipes had changed to include sesame. No root cause was recorded.", quote: "On 11 and 12 March 2026 a synchronisation fault caused 11 stores to print out-of-date ingredient labels." },
      { ref: "F5", ws: "WS15", kind: "GAP", title: "Full restore not tested since February 2025", detail: "Backups run nightly, but recovery is unproven.", quote: "a full restore has not been tested since February 2025." },
      { ref: "F6", ws: "WS07", kind: "STRENGTH", title: "Administrator access and data are well protected", detail: "Administrators use multi-factor authentication, and data is encrypted.", quote: "All administrator accounts use multi-factor authentication, and customer data is encrypted in storage and in transit." },
    ],
    risks: [
      { ws: "WS13", title: "A shopper is harmed by a wrong allergen label", description: "A synchronisation fault has already caused stores to print out-of-date labels.", consequence: "Serious harm to a shopper, legal claims and loss of trust.", impacts: { legal: 5, reputation: 5, financial: 4 }, likelihood: 2, urgency: 5, mitigation: "Find the root cause, add a label mismatch alert and confirm insurance cover.", owner: "CTO", finding: "F4", quote: "Two recipes had changed to include sesame." },
      { ws: "WS07", title: "Attack through unpatched Larder Classic", description: "High-severity weaknesses have been open for a year.", consequence: "Customer data is exposed or stores cannot trade.", impacts: { technology: 4, reputation: 4, legal: 4 }, likelihood: 3, urgency: 4, mitigation: "Fix or isolate the affected parts within 30 days.", owner: "CTO", finding: "F2", quote: "An external penetration test in November 2025 reported three high-severity findings." },
      { ws: "WS15", title: "Data cannot be restored after a failure", description: "Recovery has not been tested and there is no written plan.", consequence: "Long interruption for stores and permanent loss of data.", impacts: { operational: 5, reputation: 4 }, likelihood: 2, urgency: 3, mitigation: "Run a full restore test and write a continuity plan.", owner: "Operations Director", finding: "F5", quote: "There is no written business continuity plan." },
    ],
    maturity: [
      { ws: "WS07", level: 2, why: "Technical controls are sound, but certification and testing have slipped.", quote: "Certification, payment card compliance and recovery testing have been allowed to slip." },
      { ws: "WS15", level: 1, why: "Recovery depends on one person, and there is no written plan.", quote: "Staff rely on Owen Hartley to direct recovery." },
    ],
  },
  "19-hr-overview.docx": {
    findings: [
      { ref: "F1", ws: "WS04", kind: "ISSUE", title: "One in five engineers left in a year", detail: "Pay and uncertainty about the product plan are the main reasons.", quote: "14% across the Company and 21% in product and engineering." },
      { ref: "F2", ws: "WS04", kind: "GAP", title: "Key employees have no retention agreements", detail: "Senior engineers can leave with one month's notice.", quote: "There are no retention agreements for key employees." },
      { ref: "F3", ws: "WS04", kind: "STRENGTH", title: "Employment records are complete", detail: "All contracts are signed and right to work checks are done.", quote: "Every employee has a signed contract, and right to work checks are complete." },
    ],
    risks: [{ ws: "WS04", title: "More engineers leave during the sale", description: "Turnover is already high, and there are no retention agreements.", consequence: "The deposit return scheme and migration work slip.", impacts: { people: 4, operational: 3 }, likelihood: 3, urgency: 4, mitigation: "Agree retention terms for key engineers before the sale is announced.", owner: "HR lead", finding: "F1", quote: "Exit interviews name pay and uncertainty about the product plan as the main reasons engineers leave." }],
    maturity: [{ ws: "WS04", level: 3, why: "Contracts, records and benefits are in order; retention is the weak point.", quote: "Every employee has a signed contract, and right to work checks are complete." }],
  },
};

export type ObligationAnswer = { kind: "CONDITION_PRECEDENT" | "PRE_CLOSE" | "POST_CLOSE" | "COMMITMENT"; ws: string; title: string; detail: string; optional?: boolean; deadline: string; day: number | null; owner: string; quote: string };

export const OBLIGATIONS: Record<string, ObligationAnswer[]> = {
  "04-draft-share-purchase-agreement.docx": [
    { kind: "CONDITION_PRECEDENT", ws: "WS14", title: "Payment provider confirms its agreement continues", detail: "Castellan Payments must confirm this in writing.", deadline: "Before Completion", day: -1, owner: "M&A lead", quote: "Completion is conditional on Castellan Payments Ltd confirming in writing that its commission agreement with the Company will continue after the change of control." },
    { kind: "CONDITION_PRECEDENT", ws: "WS10", title: "Penhallow and Oakmere consent to the sale", detail: "Both group customers must consent in writing.", deadline: "Before Completion", day: -1, owner: "Commercial lead", quote: "Completion is conditional on Penhallow Convenience Group and Oakmere Food Halls each giving written consent to the change of control." },
    { kind: "CONDITION_PRECEDENT", ws: "WS09", title: "Allergen engine rights are assigned to the company", detail: "The original developer must sign an assignment.", deadline: "Before Completion", day: -1, owner: "Legal lead", quote: "Completion is conditional on the Company obtaining a signed assignment of all intellectual property in the LarderLabel allergen engine from its original developer." },
    { kind: "CONDITION_PRECEDENT", ws: "WS01", title: "No material adverse change", detail: "Nothing seriously harmful may happen between signing and completion.", deadline: "Before Completion", day: -1, owner: "M&A lead", quote: "Completion is conditional on no Material Adverse Change having occurred between signing and Completion." },
    { kind: "PRE_CLOSE", ws: "WS04", title: "Buyer consent for dividends and senior staff changes", detail: "Applies to dividends and to employees earning more than £55,000 a year.", deadline: "Between signing and Completion", day: null, owner: "Integration Manager", quote: "Between signing and Completion the Sellers shall procure that the Company does not pay any dividend, or hire or dismiss any employee earning more than £55,000 a year, without the Buyer's prior written consent." },
    { kind: "PRE_CLOSE", ws: "WS02", title: "Finance system access before completion", detail: "The Buyer needs access at least 10 business days before completion.", deadline: "At least 10 Business Days before Completion", day: -14, owner: "Finance lead", quote: "The Sellers shall give the Buyer access to the Company's finance system at least 10 Business Days before Completion." },
    { kind: "POST_CLOSE", ws: "WS01", title: "Release the CEO's personal lease guarantee", detail: "The Buyer must arrange the release of Priya Nair's guarantee.", deadline: "Within 45 days after Completion", day: 45, owner: "Legal lead", quote: "Within 45 days after Completion the Buyer shall procure the release of the personal guarantee given by Priya Nair for the lease of the Sheffield office." },
    { kind: "POST_CLOSE", ws: "WS07", title: "Hold a current Cyber Essentials Plus certificate", detail: "The certificate has expired and must be renewed.", deadline: "Within 60 days after Completion", day: 60, owner: "CTO", quote: "Within 60 days after Completion the Buyer shall procure that the Company holds a current Cyber Essentials Plus certificate." },
    { kind: "POST_CLOSE", ws: "WS02", title: "Agree the completion accounts", detail: "The parties must agree the accounts and any price adjustment.", deadline: "Within 90 days after Completion", day: 90, owner: "Finance lead", quote: "Within 90 days after Completion the parties shall agree the Completion Accounts and any adjustment to the price." },
    { kind: "COMMITMENT", ws: "WS04", title: "No redundancies for nine months", detail: "The Buyer must not make employees redundant in this period.", deadline: "First 9 months after Completion", day: 270, owner: "HR lead", quote: "The Buyer shall ensure that no employee is made redundant in the first 9 months after Completion." },
    { kind: "COMMITMENT", ws: "WS12", title: "Keep the Tarnbrook name and Sheffield office", detail: "The Buyer intends to do this for at least 24 months.", optional: true, deadline: "At least 24 months after Completion", day: null, owner: "Portfolio Director", quote: "The Buyer intends to keep the Tarnbrook name and the Sheffield office for at least 24 months after Completion." },
    { kind: "COMMITMENT", ws: "WS05", title: "Optional management share plan", detail: "The Buyer may choose to set one up.", optional: true, deadline: "None stated", day: null, owner: "Portfolio Director", quote: "The Buyer may, at its discretion, set up a share incentive plan for the management team." },
  ],
};

type Case = [oneOff: number, months: number, yearly: number, benefit: number, start: number, ramp: number];
/** Growth ideas from document 15. Someone types these into Value Creation; the app then works out the returns. */
export const GROWTH: { typeKey: string; title: string; benefitType: "REVENUE" | "COST_SAVING"; target: string; quote: string; cases: { DOWNSIDE: Case; BASE: Case; UPSIDE: Case } }[] = [
  { typeKey: "GRW-CROSS-SELL", title: "Sell LarderLabel to existing till customers", benefitType: "REVENUE", target: "Customers without LarderLabel", quote: "Management expects 12% of them, or 49 customers, to buy it at £1,200 a year each, adding £58,800 of annual revenue.", cases: { DOWNSIDE: [24_000, 2, 15_000, 30_000, 3, 6], BASE: [24_000, 2, 15_000, 58_800, 3, 6], UPSIDE: [24_000, 2, 15_000, 88_800, 3, 6] } },
  { typeKey: "GRW-PRICING", title: "Bring older Classic contracts up to list price", benefitType: "REVENUE", target: "Classic customers", quote: "A 4% increase at renewal would add £60,000 a year.", cases: { DOWNSIDE: [12_000, 2, 0, 30_000, 4, 12], BASE: [12_000, 2, 0, 60_000, 4, 12], UPSIDE: [12_000, 2, 0, 90_000, 4, 12] } },
  { typeKey: "GRW-MODERNISE", title: "Create a dedicated migration team", benefitType: "REVENUE", target: "Classic customers", quote: "A dedicated migration team would protect about £90,000 a year of Classic revenue that would otherwise be lost.", cases: { DOWNSIDE: [110_000, 6, 40_000, 45_000, 4, 12], BASE: [110_000, 6, 40_000, 90_000, 4, 12], UPSIDE: [110_000, 6, 40_000, 130_000, 4, 12] } },
  { typeKey: "GRW-COST", title: "Buy hardware through the group", benefitType: "COST_SAVING", target: "Hardware purchases", quote: "Buying through the group could save 5%, or £36,000 a year.", cases: { DOWNSIDE: [10_000, 1, 0, 21_600, 3, 0], BASE: [10_000, 1, 0, 36_000, 3, 0], UPSIDE: [10_000, 1, 0, 57_600, 3, 0] } },
];

type KeyRoleAnswer = { title: string; ws: string; holder?: string; vacant?: boolean; critical?: boolean; why: string; notice?: number; leaves?: number; handover?: number; standIn?: string; retention?: "NONE" | "AGREED"; quotes: string[] };

/** Key roles (D-32). What one role needs is spread over three documents, as it would be in a real deal. */
export const KEY_ROLES: Record<string, KeyRoleAnswer[]> = {
  "13-organisation-chart.docx": [
    { title: "Chief Executive Officer", ws: "WS05", holder: "Priya Nair", critical: true, why: "Leads the company and also acts as lead for group accounts.", quotes: ["Chief Executive Officer Priya Nair", "no agreed deputy for either founder"] },
    { title: "Chief Technology Officer", ws: "WS08", holder: "Owen Hartley", critical: true, why: "Leads product, cloud engineering and Classic maintenance.", quotes: ["Chief Technology Officer Owen Hartley", "no agreed deputy for either founder"] },
    { title: "Head of product", ws: "WS08", vacant: true, why: "Leads the product function, which has had no lead since August 2026.", quotes: ["Vacant since August 2026"] },
  ],
  "14-management-interviews.docx": [
    { title: "Chief Executive Officer", ws: "WS05", critical: true, why: "Looks after the ten largest customers personally.", quotes: ["I speak to all ten of them myself, and they would call me before anyone else."] },
    { title: "Chief Technology Officer", ws: "WS08", critical: true, leaves: 9, handover: 6, why: "The only person who can run the synchronisation engine today.", quotes: ["I expect to leave about nine months after completion.", "nobody could today. Samira Holt could learn it, but we would need at least six months working side by side."] },
  ],
  "19-hr-overview.docx": [
    { title: "Senior engineers", ws: "WS08", notice: 1, retention: "NONE", why: "Turnover in product and engineering is higher than in the rest of the company.", quotes: ["Notice periods are three months for the founders and one month for all other staff, including senior engineers.", "There are no retention agreements for key employees.", "Voluntary turnover in the 12 months to 30 November 2026 was 14% across the Company and 21% in product and engineering."] },
    { title: "Head of product", ws: "WS08", vacant: true, why: "One of three vacant roles.", quotes: ["Three roles are vacant: head of product, senior cloud engineer and support team leader."] },
  ],
};

type AdjustmentAnswer = { kind: "ADJUSTMENT" | "DEBT_LIKE"; title: string; sellers: number | null; supported: number; reason: string; quote: string };
const DEBT_QUOTE = "corporation tax of £112,000, office repair obligations of £45,000 and unpaid holiday of £38,000";
const DEBT_REASON = "Diligence proposes treating this as debt.";

export const ADJUSTMENTS: Record<string, AdjustmentAnswer[]> = {
  "09-financial-due-diligence.docx": [
    { kind: "ADJUSTMENT", title: "Founder pay above market rate", sellers: 96_000, supported: 50_000, reason: "Replacement cost for two directors is higher than the sellers assume.", quote: "Founder pay above market rate £96,000 £50,000 Replacement cost for two directors is higher than the sellers assume" },
    { kind: "ADJUSTMENT", title: "One-off legal costs", sellers: 60_000, supported: 60_000, reason: "Supported by invoices.", quote: "One-off legal costs £60,000 £60,000 Supported by invoices" },
    { kind: "ADJUSTMENT", title: "Cloud migration costs treated as one-off", sellers: 90_000, supported: 0, reason: "Migration will continue for years, so this is a running cost.", quote: "Cloud migration costs treated as one-off £90,000 £0 Migration will continue for years, so this is a running cost" },
    { kind: "DEBT_LIKE", title: "Corporation tax", sellers: null, supported: 112_000, reason: DEBT_REASON, quote: DEBT_QUOTE },
    { kind: "DEBT_LIKE", title: "Office repair obligations", sellers: null, supported: 45_000, reason: DEBT_REASON, quote: DEBT_QUOTE },
    { kind: "DEBT_LIKE", title: "Unpaid holiday", sellers: null, supported: 38_000, reason: DEBT_REASON, quote: DEBT_QUOTE },
  ],
};
