/**
 * Generates the synthetic Project Atlas draft share purchase agreement extract (Word):
 *   test-data/project-atlas/synthetic-documents/07-draft-spa-extract.docx
 *
 * A short, plain-English extract of the clauses that create conditions, obligations and commitments.
 * Milestone 4 proposes obligations from it. Everything here is fictional and is not a legal template:
 * it was written for A2IK test purposes only and must not be used as, or relied on as, legal drafting.
 */
import { writeFileSync } from "node:fs";
import path from "node:path";
import { Document, HeadingLevel, Packer, Paragraph } from "docx";

const OUT = path.join(process.cwd(), "test-data/project-atlas/synthetic-documents/07-draft-spa-extract.docx");

const p = (text: string) => new Paragraph({ text });
const h = (text: string) => new Paragraph({ text, heading: HeadingLevel.HEADING_1 });

const doc = new Document({
  creator: "A2IK synthetic test data generator",
  title: "Project Atlas - Draft share purchase agreement, extract of obligations (synthetic)",
  sections: [
    {
      children: [
        p("Project Atlas: extract of obligations from the draft share purchase agreement between the Sellers and Northbridge Software Holdings Limited (the Buyer) for Atlas People Software Ltd (the Company). Draft 3, December 2026."),
        p("This document is entirely fictional synthetic test material for the A2IK proof of concept. It is not legal drafting and must not be relied on."),
        h("1. Conditions to Completion"),
        p("Completion is conditional on the Company obtaining the written consent of Calder Logistics Ltd to the change of control under its master services agreement."),
        p("Completion is conditional on no Material Adverse Change having occurred between signing and Completion."),
        h("2. Conduct of business before Completion"),
        p("Between signing and Completion the Sellers shall procure that the Company does not hire or dismiss any employee earning more than £60,000 a year without the Buyer's prior written consent."),
        p("The Sellers shall give the Buyer access to the Company's finance and payroll systems at least 10 Business Days before Completion so that Day 1 reporting can be prepared."),
        h("3. Obligations after Completion"),
        p("Within 30 days after Completion the Buyer shall procure that the Company replaces the personal guarantee given by Daniel Price for the Company's office lease in Leeds."),
        p("Within 60 days after Completion the Buyer shall procure that the Company offers every employee the opportunity to join the Buyer's group pension scheme on terms no less favourable than those of the current scheme."),
        p("Within 90 days after Completion the parties shall agree the Completion Accounts and any adjustment to the consideration."),
        h("4. Commitments to the Sellers and employees"),
        p("The Buyer intends to retain the Atlas brand and the Leeds office for at least 24 months after Completion."),
        p("The Buyer may, at its discretion, introduce a management incentive plan for the senior team within 12 months after Completion."),
        p("The Buyer shall ensure that no employee of the Company is made redundant in the first 6 months after Completion, other than for gross misconduct."),
      ],
    },
  ],
});

Packer.toBuffer(doc).then((buffer) => {
  writeFileSync(OUT, buffer);
  console.log(`Wrote ${path.relative(process.cwd(), OUT)}`);
});
