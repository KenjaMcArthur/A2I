/**
 * Generates the synthetic Project Atlas due diligence notes (Word):
 *   test-data/project-atlas/synthetic-documents/06-dd-findings-notes.docx
 *
 * Short working notes from the (fictional) deal team's diligence calls, one section per priority workstream.
 * Milestone 3 proposes findings, risks and maturity ratings from it. Everything here is fictional.
 */
import { writeFileSync } from "node:fs";
import path from "node:path";
import { Document, HeadingLevel, Packer, Paragraph } from "docx";

const OUT = path.join(process.cwd(), "test-data/project-atlas/synthetic-documents/06-dd-findings-notes.docx");

const p = (text: string) => new Paragraph({ text });
const h = (text: string) => new Paragraph({ text, heading: HeadingLevel.HEADING_1 });

const doc = new Document({
  creator: "A2IK synthetic test data generator",
  title: "Project Atlas - Due diligence working notes (synthetic)",
  sections: [
    {
      children: [
        p("Project Atlas: due diligence working notes from management calls, June 2026."),
        p("This document is entirely fictional. It was created as synthetic test material for the A2IK proof of concept."),
        h("1. Finance and accounting"),
        p("The FY2025 accounts are management accounts; the statutory audit for FY2025 has not yet been signed."),
        p("Monthly management reporting is built by the finance manager in spreadsheets and takes about 15 working days after month end."),
        p("There is no budget-versus-actual review at board level. Revenue recognition for multi-year managed payroll contracts has not been reviewed by an external adviser."),
        h("2. Leadership and succession"),
        p("Daniel Price personally manages the 20 largest customer relationships and approves every price change."),
        p("Helen Ward is the only person who fully understands the payroll calculation engine in the legacy product."),
        p("Both founders have indicated they would stay for 12 months after completion, not the 18 months assumed in the thesis."),
        p("There is no second-line management team; the finance manager, support lead and payroll operations lead all report directly to the CEO."),
        h("3. Cybersecurity and data protection"),
        p("ISO/IEC 27001 certification covers the cloud platform and managed payroll operations, but not the legacy on-premise product."),
        p("The last external penetration test was in March 2024. Two high-severity findings on the legacy product remain open."),
        p("In August 2025 a misdirected payslip email exposed one employee's payroll data at a customer; it was reported to the customer but assessed as not reportable to the regulator."),
        p("Backups of the cloud platform are tested quarterly and restored successfully in the last test."),
        h("4. Customer success and retention"),
        p("Customer churn is concentrated among customers with fewer than 100 employees, mostly on the legacy product."),
        p("Three of the ten largest customers have contracts that allow termination on a change of control."),
        p("There is no formal customer satisfaction measurement; the support team tracks ticket volumes only."),
        p("About 40% of payroll-only customers have asked about HR modules in the last year, according to the sales lead."),
      ],
    },
  ],
});

Packer.toBuffer(doc).then((buffer) => {
  writeFileSync(OUT, buffer);
  console.log(`Wrote ${path.relative(process.cwd(), OUT)}`);
});
