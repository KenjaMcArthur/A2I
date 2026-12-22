import "dotenv/config";
import { execSync } from "node:child_process";
import { Client } from "pg";

/** Fresh test database for every end-to-end run: migrate, empty, then seed demo users. */
export default async function globalSetup() {
  const url = process.env.DATABASE_URL_TEST;
  if (!url) throw new Error("DATABASE_URL_TEST is not set. Copy .env.example to .env (see README).");
  const env = { ...process.env, DATABASE_URL: url };
  execSync("pnpm exec prisma migrate deploy", { stdio: "inherit", env });

  const client = new Client({ connectionString: url });
  await client.connect();
  await client.query(
     'TRUNCATE "Session", "RoadmapDependency", "EnvelopeApproval", "BusinessCase", "Opportunity", "PlanApproval", "HandoverAcknowledgement", "PlanDateChange", "StageEvent", "ReadinessItem", "Obligation", "ActivityDependency", "Activity", "MandateItem", "TomDecision", "Citation", "_DdQuestionToFact", "DdQuestion", "ThesisItem", "Risk", "Finding", "MaturityAssessment", "ReviewDecision", "Evidence", "Fact", "ExtractionRun", "DocumentChunk", "DocumentVersion", "Document", "AuditEvent", "AcquisitionMember", "Acquisition", "User", "Organisation" RESTART IDENTITY CASCADE',
  );
  await client.end();

  execSync("pnpm exec tsx prisma/seed.ts", { stdio: "inherit", env });
}
