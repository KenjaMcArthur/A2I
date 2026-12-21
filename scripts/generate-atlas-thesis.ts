/**
 * Generates the synthetic Project Atlas investment thesis (Word):
 *   test-data/project-atlas/synthetic-documents/05-investment-thesis.docx
 *
 * The (fictional) acquirer's rationale, objectives and assumptions for buying Atlas, written for the
 * investment committee. Milestone 3 proposes thesis records from it. Everything here is fictional.
 */
import { writeFileSync } from "node:fs";
import path from "node:path";
import { Document, HeadingLevel, Packer, Paragraph } from "docx";

const OUT = path.join(process.cwd(), "test-data/project-atlas/synthetic-documents/05-investment-thesis.docx");

const p = (text: string) => new Paragraph({ text });
const h = (text: string) => new Paragraph({ text, heading: HeadingLevel.HEADING_1 });

const doc = new Document({
  creator: "A2IK synthetic test data generator",
  title: "Project Atlas - Investment thesis (synthetic)",
  sections: [
    {
      children: [
        p("Project Atlas: investment thesis for the investment committee of Northbridge Software Holdings, May 2026."),
        p("This document is entirely fictional. It was created as synthetic test material for the A2IK proof of concept."),
        h("1. Rationale"),
        p("Atlas is a profitable UK payroll and HR software business with a loyal customer base and a high share of recurring revenue."),
        p("Payroll is a critical, regulated process that customers rarely change, which makes Atlas revenue resilient through economic cycles."),
        p("We intend to hold Atlas permanently and run it as an autonomous business, aligning only finance reporting, security standards and governance with the group."),
        h("2. Objectives"),
        p("Objective 1: protect the customer base through the ownership change. Success measure: gross revenue retention of at least 92% in each of the first two years."),
        p("Objective 2: complete the migration of on-premise customers to the cloud platform. Success measure: at least 90% of customers on the cloud platform by March 2028."),
        p("Objective 3: grow revenue from existing customers through pricing and cross-selling AtlasHR to payroll-only customers. Success measure: net revenue retention of 106% by FY2028."),
        p("Objective 4: reduce dependence on the founders by building a leadership team that can run Atlas without them. Success measure: a named successor for the CEO and the CTO within 12 months of completion."),
        p("Objective 5: replace manual management reporting with monthly group reporting. Success measure: monthly accounts delivered within 10 working days of month end within six months of completion."),
        h("3. Key assumptions"),
        p("Assumption 1: customers will accept a price increase of about 5% at their next renewal without a material rise in churn."),
        p("Assumption 2: the founders will stay for a transition period of at least 18 months after completion."),
        p("Assumption 3: the cloud migration can be completed without additional engineering headcount, using the existing legacy product team."),
        p("Assumption 4: no material security or data protection liabilities will be found in due diligence."),
        h("4. What would change our view"),
        p("Evidence of rising churn among larger customers, a security incident involving customer payroll data, or the founders being unwilling to commit to a transition period."),
      ],
    },
  ],
});

Packer.toBuffer(doc).then((buffer) => {
  writeFileSync(OUT, buffer);
  console.log(`Wrote ${path.relative(process.cwd(), OUT)}`);
});
