import { db } from "@/lib/db";

/** Empty the test database and create a fictional organisation with five users (none on any acquisition yet). */
export async function resetDatabase() {
  await db.$executeRawUnsafe(
    'TRUNCATE "Session", "RoadmapDependency", "EnvelopeApproval", "BusinessCase", "Opportunity", "PlanApproval", "HandoverAcknowledgement", "PlanDateChange", "StageEvent", "ReadinessItem", "Obligation", "ActivityDependency", "Activity", "MandateItem", "TomDecision", "Citation", "_DdQuestionToFact", "DdQuestion", "ThesisItem", "Risk", "Finding", "MaturityAssessment", "ReviewDecision", "Evidence", "Fact", "ExtractionRun", "DocumentChunk", "DocumentVersion", "Document", "AuditEvent", "AcquisitionMember", "Acquisition", "User", "Organisation" RESTART IDENTITY CASCADE',
  );

  const org = await db.organisation.create({ data: { name: "Test Holdings (fictional)" } });
  const [im, pd, outsider, lead, target] = await Promise.all(
    ["im", "pd", "outsider", "lead", "target"].map((k) =>
      db.user.create({ data: { organisationId: org.id, name: `Test ${k}`, email: `${k}@test.example` } }),
    ),
  );
  return { org, im, pd, outsider, lead, target };
}
