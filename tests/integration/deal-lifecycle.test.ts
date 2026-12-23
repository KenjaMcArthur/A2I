import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { createAcquisition } from "@/modules/acquisitions/service";
import { getAssessment } from "@/modules/assessment/queries";
import { proposeFromAllDocuments } from "@/modules/assessment/proposals";
import { uploadDocument } from "@/modules/documents/service";
import { approvePlan, getGates } from "@/modules/planning/gates";
import { generateActivities } from "@/modules/planning/plan";
import { changeCompletionDate, getDateChangePreview, getStageHistory, recordStage } from "@/modules/planning/stages";
import { addMember, releaseAccess, TeamChangeRejectedError } from "@/modules/team/service";
import { resetDatabase } from "../support/fixtures";

/**
 * On-hold and abandoned deals (milestone 8; PRD FR-23 and the lifecycle rule in section 1): pausing or abandoning
 * needs a reason, keeps every record and the history, never widens or narrows who sees what by accident, and
 * stops the plan being approved until a person records that the deal is back on.
 */
let users: Awaited<ReturnType<typeof resetDatabase>>;
let acquisitionId: string;
const on = (d: string) => new Date(`${d}T00:00:00Z`);

beforeEach(async () => {
  users = await resetDatabase();
  acquisitionId = (await createAcquisition(users.im.id, { codeName: "Project Atlas", sector: "HR & Payroll Software", country: "GB", currency: "GBP" })).id;
  await addMember(users.im.id, acquisitionId, users.pd.id, "PORTFOLIO_DIRECTOR");
  await addMember(users.im.id, acquisitionId, users.lead.id, "FUNCTIONAL_LEAD");
  const file = "06-dd-findings-notes.docx";
  await uploadDocument(users.im.id, acquisitionId, { title: "DD notes", fileName: file, data: new Uint8Array(readFileSync(path.join(process.cwd(), "test-data/project-atlas/synthetic-documents", file))) });
  await proposeFromAllDocuments(users.im.id, acquisitionId);
}, 60_000);

afterAll(async () => {
  await db.$disconnect();
});

describe("deals on hold and abandoned (milestone 8)", () => {
  it("putting a deal on hold needs a reason, is audited, and keeps every record", async () => {
    const before = { risks: await db.risk.count({ where: { acquisitionId } }), documents: await db.document.count({ where: { acquisitionId } }) };
    await expect(recordStage(users.im.id, acquisitionId, { stage: "ON_HOLD", occurredOn: on("2027-02-01"), note: "  " })).rejects.toThrow(/Give a reason/);
    await recordStage(users.im.id, acquisitionId, { stage: "ON_HOLD", occurredOn: on("2027-02-01"), note: "Seller refinancing" });

    expect((await db.acquisition.findUniqueOrThrow({ where: { id: acquisitionId } })).stage).toBe("ON_HOLD");
    expect(await db.risk.count({ where: { acquisitionId } })).toBe(before.risks);
    expect(await db.document.count({ where: { acquisitionId } })).toBe(before.documents);
    expect((await getStageHistory(users.pd.id, acquisitionId)).map((e) => [e.stage, e.note])).toEqual([["ON_HOLD", "Seller refinancing"]]);
    expect(await db.auditEvent.findFirst({ where: { acquisitionId, action: "deal.stage_recorded" } })).toMatchObject({ before: { stage: "LOI" }, after: { stage: "ON_HOLD", note: "Seller refinancing" } });
  });

  it("a deal paused after signing still counts as signed, so a functional lead keeps what they could see", async () => {
    const im = await getAssessment(users.im.id, acquisitionId);
    expect((await getAssessment(users.lead.id, acquisitionId)).risks).toHaveLength(0);
    await recordStage(users.im.id, acquisitionId, { stage: "SPA_SIGNED", occurredOn: on("2027-01-15"), note: "" });
    await recordStage(users.im.id, acquisitionId, { stage: "ON_HOLD", occurredOn: on("2027-02-01"), note: "Regulator query" });
    expect((await getAssessment(users.lead.id, acquisitionId)).risks).toHaveLength(im.risks.length);
  });

  it("the plan can't be approved while the deal is on hold or abandoned, and the refusal changes nothing", async () => {
    await changeCompletionDate(users.im.id, acquisitionId, on("2027-03-31"), "Expected");
    await generateActivities(users.im.id, acquisitionId);
    for (const [stage, word] of [["ON_HOLD", "on hold"], ["ABANDONED", "abandoned"]] as const) {
      await recordStage(users.im.id, acquisitionId, { stage, occurredOn: on("2027-02-01"), note: "Paused by the investment committee" });
      await expect(approvePlan(users.pd.id, acquisitionId, "")).rejects.toThrow(`The deal is ${word}`);
      expect(await getGates(users.pd.id, acquisitionId)).toMatchObject({ paused: word, readyForApproval: false });
      expect((await db.acquisition.findUniqueOrThrow({ where: { id: acquisitionId } })).stage).toBe(stage);
    }
    expect(await db.planApproval.count({ where: { acquisitionId } })).toBe(0);

    // Once a person records that the deal is back on, approval follows the usual gates again.
    await recordStage(users.im.id, acquisitionId, { stage: "DUE_DILIGENCE", occurredOn: on("2027-03-01"), note: "Back on" });
    await expect(approvePlan(users.pd.id, acquisitionId, "")).rejects.toThrow(/Failing:/);
    expect((await getGates(users.pd.id, acquisitionId)).paused).toBeNull();
  });

  it("a delayed closing on a paused deal is proposed, not applied, until a person accepts it", async () => {
    await changeCompletionDate(users.im.id, acquisitionId, on("2027-03-31"), "Expected");
    await generateActivities(users.im.id, acquisitionId);
    await recordStage(users.im.id, acquisitionId, { stage: "ON_HOLD", occurredOn: on("2027-02-01"), note: "Financing delayed" });
    const result = await changeCompletionDate(users.im.id, acquisitionId, on("2027-06-30"), "Closing delayed by the hold");
    expect(result.applied).toBe(false);
    expect((await db.acquisition.findUniqueOrThrow({ where: { id: acquisitionId } })).expectedCompletion).toEqual(on("2027-03-31"));
    expect((await getDateChangePreview(users.im.id, acquisitionId, on("2027-02-02")))).not.toBeNull();
  });

  it("an abandoned deal that never completed can't release access to the target's own managers", async () => {
    await addMember(users.im.id, acquisitionId, users.target.id, "ACQUIRED_LEADERSHIP");
    await recordStage(users.im.id, acquisitionId, { stage: "ABANDONED", occurredOn: on("2027-02-01"), note: "Price gap" });
    await expect(releaseAccess(users.im.id, acquisitionId, users.target.id)).rejects.toThrow(TeamChangeRejectedError);
  });
});
