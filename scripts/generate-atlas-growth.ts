/**
 * Generates the synthetic Project Atlas growth workshop note (Word):
 *   test-data/project-atlas/synthetic-documents/08-growth-workshop-notes.docx
 *
 * Notes from a fictional value creation workshop with the Atlas management team: four ideas, each with the
 * management's own estimates for three cases. Milestone 5 business cases cite these figures as management
 * estimates; A2IK's code then works out payback and returns. Everything here is fictional test material.
 */
import { writeFileSync } from "node:fs";
import path from "node:path";
import { Document, HeadingLevel, Packer, Paragraph } from "docx";

const OUT = path.join(process.cwd(), "test-data/project-atlas/synthetic-documents/08-growth-workshop-notes.docx");

const p = (text: string) => new Paragraph({ text });
const h = (text: string) => new Paragraph({ text, heading: HeadingLevel.HEADING_1 });

const doc = new Document({
  creator: "A2IK synthetic test data generator",
  title: "Project Atlas - Value creation workshop notes (synthetic)",
  sections: [
    {
      children: [
        p("Project Atlas: notes from the value creation workshop with the Atlas management team and Northbridge Software Holdings, 9 December 2026. Figures are management estimates, not audited or validated."),
        p("This document is entirely fictional synthetic test material for the A2IK proof of concept."),
        h("1. Sell HR modules to payroll-only customers"),
        p("About 210 customers use payroll only. Management expects 15% of them to take the HR module in the first year at £2,400 a year each, which is £75,600 of new annual revenue. Downside 8% take-up (£40,320), upside 20% (£100,800)."),
        p("Cost: a one-off £30,000 for sales enablement and a campaign over two months, and £18,000 a year for a share of an account manager. First sales are expected in month 3, with take-up building over six months."),
        h("2. Align legacy contract prices at renewal"),
        p("Legacy contracts worth about £1.2 million a year are priced below the current list. A 5% increase at renewal would add £60,000 a year. Downside 3% (£36,000), upside 6% (£72,000)."),
        p("Cost: a one-off £8,000 for contract review and customer letters in the first month. Renewals start in month 4 and run across twelve months."),
        h("3. Keep small legacy customers through the cloud move"),
        p("Small legacy customers churn more during migration. A migration success programme would protect about £50,000 a year of revenue that would otherwise be lost. Downside £25,000, upside £70,000."),
        p("Cost: a one-off £20,000 over three months for migration tooling and training, and £15,000 a year for a part-time migration success role, starting in month 2 and reaching full effect over three months."),
        h("4. Automate monthly reporting"),
        p("Monthly reporting takes about 15 working days and relies on a finance contractor. Automating the reporting pack would remove £24,000 a year of contractor cost. Downside £18,000, upside £30,000."),
        p("Cost: a one-off £35,000 over three months and a £6,000 a year reporting tool licence. Savings start in month 4."),
      ],
    },
  ],
});

Packer.toBuffer(doc).then((buffer) => {
  writeFileSync(OUT, buffer);
  console.log(`Wrote ${path.relative(process.cwd(), OUT)}`);
});
