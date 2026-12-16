/**
 * Generates the synthetic Project Atlas management Q&A (Word):
 *   test-data/project-atlas/synthetic-documents/04-management-qa.docx
 *
 * Management's written answers to buyer questions raised by the IM: it confirms the headcount (resolving
 * the 62 vs 58 conflict) and states the security certification (the last missing required field).
 * Everything here is fictional.
 */
import { writeFileSync } from "node:fs";
import path from "node:path";
import { Document, HeadingLevel, Packer, Paragraph } from "docx";

const OUT = path.join(process.cwd(), "test-data/project-atlas/synthetic-documents/04-management-qa.docx");

const p = (text: string) => new Paragraph({ text });
const h = (text: string) => new Paragraph({ text, heading: HeadingLevel.HEADING_1 });

const doc = new Document({
  creator: "A2IK synthetic test data generator",
  title: "Project Atlas - Management responses to buyer questions (synthetic)",
  sections: [
    {
      children: [
        p("Project Atlas: management responses to buyer questions, April 2026."),
        p("This document is entirely fictional. It was created as synthetic test material for the A2IK proof of concept."),
        h("1. Headcount"),
        p("Question: the Information Memorandum gives 62 employees on page 2 and 58 on page 6. Which is correct?"),
        p("Answer: Atlas employed 62 people at 31 March 2025. The figure of 58 was an earlier count from September 2024 and is out of date."),
        h("2. Information security"),
        p("Question: does Atlas hold any information security certification?"),
        p("Answer: Atlas has held ISO/IEC 27001 certification since 2021. The certificate was last renewed in November 2024 and covers the cloud platform and managed payroll operations."),
        h("3. Customer concentration"),
        p("Question: how concentrated is revenue among the largest customers?"),
        p("Answer: please refer to the customer schedule in the financial pack, which lists annual recurring revenue for every customer."),
      ],
    },
  ],
});

Packer.toBuffer(doc).then((buffer) => {
  writeFileSync(OUT, buffer);
  console.log(`Wrote ${path.relative(process.cwd(), OUT)}`);
});
