import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { AccessDeniedError, listAcquisitionsForUser, requireAcquisitionAccess } from "@/security/access";
import { createAcquisition } from "@/modules/acquisitions/service";
import { listDocuments } from "@/modules/documents/service";
import { uploadDocument } from "@/modules/documents/service";
import { getProfile } from "@/modules/knowledge-base/profile";
import { approveFact } from "@/modules/knowledge-base/review";
import { recordStage } from "@/modules/planning/stages";
import { addMember, changeRole, getTeam, releaseAccess, removeMember, setDocumentConfidentiality, TeamChangeRejectedError } from "@/modules/team/service";
import { getDecisionRegister, getRecordHistory, registerCsv } from "@/modules/governance/register";
import { resetDatabase } from "../support/fixtures";

let users: Awaited<ReturnType<typeof resetDatabase>>;
let acquisitionId: string;
const imPdf = () => readFileSync(path.join(process.cwd(), "test-data/project-atlas/synthetic-documents/02-information-memorandum.pdf"));

beforeEach(async () => {
  users = await resetDatabase();
  acquisitionId = (await createAcquisition(users.im.id, { codeName: "Project Atlas", sector: "HR & Payroll Software", country: "GB", currency: "GBP" })).id;
});

afterAll(async () => {
  await db.$disconnect();
});

/** A fact with evidence on page 1 of the given version, approved by the Integration Manager. */
async function approvedFact(versionId: string) {
  const chunk = await db.documentChunk.findFirstOrThrow({ where: { versionId, index: 1 } });
  const fact = await db.fact.create({
    data: {
      acquisitionId,
      fieldKey: "company_name",
      valueText: "Atlas Payroll Ltd",
      evidence: { create: { chunkId: chunk.id, quote: chunk.text.slice(0, 20), quoteVerified: true } },
    },
  });
  await approveFact(users.im.id, acquisitionId, fact.id);
  return fact;
}

describe("the team page", () => {
  it("adds, changes and removes members, writes the audit trail, and keeps one Integration Manager", async () => {
    await addMember(users.im.id, acquisitionId, users.lead.id, "FUNCTIONAL_LEAD");
    await expect(addMember(users.im.id, acquisitionId, users.lead.id, "VIEWER")).rejects.toBeInstanceOf(TeamChangeRejectedError);
    await changeRole(users.im.id, acquisitionId, users.lead.id, "MA_TEAM");
    expect((await requireAcquisitionAccess(users.lead.id, acquisitionId)).role).toBe("MA_TEAM");
    await removeMember(users.im.id, acquisitionId, users.lead.id);
    await expect(requireAcquisitionAccess(users.lead.id, acquisitionId)).rejects.toBeInstanceOf(AccessDeniedError);

    // The only Integration Manager can't be removed or demoted, even by a Portfolio Director.
    await addMember(users.im.id, acquisitionId, users.pd.id, "PORTFOLIO_DIRECTOR");
    await expect(removeMember(users.pd.id, acquisitionId, users.im.id)).rejects.toThrow(/needs an Integration Manager/);
    await expect(changeRole(users.pd.id, acquisitionId, users.im.id, "VIEWER")).rejects.toThrow(/needs an Integration Manager/);

    // Only editors change the team.
    await addMember(users.im.id, acquisitionId, users.lead.id, "FUNCTIONAL_LEAD");
    await expect(addMember(users.lead.id, acquisitionId, users.outsider.id, "VIEWER")).rejects.toBeInstanceOf(AccessDeniedError);

    const actions = (await db.auditEvent.findMany({ where: { acquisitionId, action: { startsWith: "member." } }, orderBy: { createdAt: "asc" } })).map((e) => e.action);
    expect(actions).toEqual(["member.added", "member.role_changed", "member.removed", "member.added", "member.added"]);
  });
});

describe("stage permissions", () => {
  it("keeps acquired leadership out until completion and a person's release", async () => {
    await addMember(users.im.id, acquisitionId, users.target.id, "ACQUIRED_LEADERSHIP");
    await expect(requireAcquisitionAccess(users.target.id, acquisitionId)).rejects.toBeInstanceOf(AccessDeniedError);
    expect(await listAcquisitionsForUser(users.target.id)).toHaveLength(0);
    expect((await getTeam(users.im.id, acquisitionId)).canRelease).toBe(false);
    await expect(releaseAccess(users.im.id, acquisitionId, users.target.id)).rejects.toThrow(/only after completion/);

    // Completion alone opens nothing: a person must release access.
    await recordStage(users.im.id, acquisitionId, { stage: "COMPLETED", occurredOn: new Date("2027-03-01"), note: "" });
    await expect(requireAcquisitionAccess(users.target.id, acquisitionId)).rejects.toBeInstanceOf(AccessDeniedError);
    expect((await getTeam(users.im.id, acquisitionId)).members.find((m) => m.userId === users.target.id)?.awaitingRelease).toBe(true);

    await releaseAccess(users.im.id, acquisitionId, users.target.id);
    expect((await requireAcquisitionAccess(users.target.id, acquisitionId)).role).toBe("ACQUIRED_LEADERSHIP");
    expect(await listAcquisitionsForUser(users.target.id)).toHaveLength(1);

    // Moving someone back into that role closes access again until it is released again.
    await changeRole(users.im.id, acquisitionId, users.target.id, "VIEWER");
    await changeRole(users.im.id, acquisitionId, users.target.id, "ACQUIRED_LEADERSHIP");
    await expect(requireAcquisitionAccess(users.target.id, acquisitionId)).rejects.toBeInstanceOf(AccessDeniedError);
  });

  it("shows a functional lead controlled documents (and their facts) only from SPA signing, and restricted ones never", async () => {
    const { document, version } = await uploadDocument(users.im.id, acquisitionId, { title: "IM", fileName: "im.pdf", data: imPdf() });
    await approvedFact(version.id);
    await addMember(users.im.id, acquisitionId, users.lead.id, "FUNCTIONAL_LEAD");

    // Before the SPA: the controlled IM and its fact are invisible to the lead, but not to the Integration Manager.
    expect(document.confidentiality).toBe("CONTROLLED");
    expect(await listDocuments(users.lead.id, acquisitionId)).toHaveLength(0);
    const leadProfile = await getProfile(users.lead.id, acquisitionId);
    expect(leadProfile.fields.find((f) => f.field.key === "company_name")?.approved).toHaveLength(0);
    expect((await getProfile(users.im.id, acquisitionId)).fields.find((f) => f.field.key === "company_name")?.approved).toHaveLength(1);

    // From SPA signing: visible.
    await recordStage(users.im.id, acquisitionId, { stage: "SPA_SIGNED", occurredOn: new Date("2027-02-15"), note: "" });
    expect(await listDocuments(users.lead.id, acquisitionId)).toHaveLength(1);
    expect((await getProfile(users.lead.id, acquisitionId)).fields.find((f) => f.field.key === "company_name")?.approved).toHaveLength(1);

    // Restricted: never, and the change is audited.
    await setDocumentConfidentiality(users.im.id, acquisitionId, document.id, "RESTRICTED");
    expect(await listDocuments(users.lead.id, acquisitionId)).toHaveLength(0);
    await expect(setDocumentConfidentiality(users.lead.id, acquisitionId, document.id, "SHARED")).rejects.toBeInstanceOf(AccessDeniedError);
    expect(await db.auditEvent.count({ where: { acquisitionId, action: "document.confidentiality_changed" } })).toBe(1);
  });
});

describe("governance", () => {
  it("lists decisions with filters and CSV, and shows a record's history", async () => {
    const { version } = await uploadDocument(users.im.id, acquisitionId, { title: "IM", fileName: "im.pdf", data: imPdf() });
    const fact = await approvedFact(version.id);
    await addMember(users.im.id, acquisitionId, users.pd.id, "PORTFOLIO_DIRECTOR");

    const all = await getDecisionRegister(users.im.id, acquisitionId);
    expect(all.rows.map((r) => [r.kind, r.label])).toEqual([
      ["Permission", "Member added"],
      ["Approval", "Fact approved"],
    ]);
    expect(all.rows[0].detail).toContain("Test pd");
    const permissions = await getDecisionRegister(users.im.id, acquisitionId, { kind: "Permission" });
    expect(permissions.rows).toHaveLength(1);
    // Uploads and the acquisition's creation are routine activity, not decisions.
    expect(all.rows.some((r) => r.action === "document.uploaded")).toBe(false);

    const csv = registerCsv(all.rows);
    expect(csv.split("\r\n")[0]).toBe('"When (UTC)","Kind","Decision","Details","By"');
    expect(csv).toContain('"Fact approved"');

    const history = await getRecordHistory(users.im.id, acquisitionId, "fact", fact.id);
    expect(history?.rows.map((r) => r.label)).toEqual(["Fact proposed", "Fact approved"]);
    await expect(getDecisionRegister(users.outsider.id, acquisitionId)).rejects.toBeInstanceOf(AccessDeniedError);
  });
});
