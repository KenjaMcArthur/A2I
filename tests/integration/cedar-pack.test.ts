import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { createAcquisition } from "@/modules/acquisitions/service";
import { impactsOf, scoreRisk } from "@/modules/assessment/scoring";
import { proposeFromAllDocuments } from "@/modules/assessment/proposals";
import { uploadDocument } from "@/modules/documents/service";
import { runExtraction } from "@/modules/knowledge-base/extraction";
import { getProfile } from "@/modules/knowledge-base/profile";
import { approvePlan } from "@/modules/planning/gates";
import { proposeObligations } from "@/modules/planning/obligations";
import { generateActivities } from "@/modules/planning/plan";
import { changeCompletionDate, getStageHistory, recordStage } from "@/modules/planning/stages";
import { addMember, releaseAccess, TeamChangeRejectedError } from "@/modules/team/service";
import { resetDatabase } from "../support/fixtures";

/**
 * Loads the synthetic Project Cedar pack (milestone 8, D-26) the way a person would, compares it with the answer
 * keys, then follows the deal through "on hold" and "abandoned" as documents 07 and 08 describe.
 */
const dir = path.join(process.cwd(), "test-data/project-cedar");
const files = readdirSync(path.join(dir, "synthetic-documents")).sort();
const key = (name: string) => JSON.parse(readFileSync(path.join(dir, "expected-results", name), "utf8"));
const keyFor = (file: string, kind: string) => {
  const name = file.replace(/\.\w+$/, `.${kind}.json`);
  return existsSync(path.join(dir, "expected-results", name)) ? key(name) : null;
};

let users: Awaited<ReturnType<typeof resetDatabase>>;
let acquisitionId: string;
const versions = new Map<string, string>();

beforeAll(async () => {
  users = await resetDatabase();
  acquisitionId = (await createAcquisition(users.im.id, { codeName: "Project Cedar", sector: "HR & Payroll Software", country: "GB", currency: "GBP" })).id;
  await addMember(users.im.id, acquisitionId, users.pd.id, "PORTFOLIO_DIRECTOR");
  for (const file of files) {
    const data = new Uint8Array(readFileSync(path.join(dir, "synthetic-documents", file)));
    versions.set(file, (await uploadDocument(users.im.id, acquisitionId, { title: file, fileName: file, data })).version.id);
  }
}, 120_000);

afterAll(async () => {
  await db.$disconnect();
});

describe("Project Cedar pack (milestone 8)", () => {
  it("has eight documents that all upload", () => {
    expect(files).toHaveLength(8);
    expect(versions.size).toBe(8);
  });

  it("the memorandum alone leaves four required fields missing, and nothing is taken from the planted page", async () => {
    const other = await createAcquisition(users.im.id, { codeName: "Project Cedar IM only", sector: "HR & Payroll Software", country: "GB", currency: "GBP" });
    const file = "02-information-memorandum.pdf";
    const { version } = await uploadDocument(users.im.id, other.id, { title: file, fileName: file, data: new Uint8Array(readFileSync(path.join(dir, "synthetic-documents", file))) });
    await runExtraction(users.im.id, other.id, version.id);
    const profile = await getProfile(users.im.id, other.id);
    const gaps = key("conflicts-and-gaps.json");
    expect(profile.missing.map((f) => f.key).sort()).toEqual([...gaps.missingFromInformationMemorandumAlone].sort());

    const facts = await db.fact.findMany({ where: { acquisitionId: other.id }, include: { evidence: { include: { chunk: true } } } });
    expect(facts.filter((f) => f.evidence.some((e) => e.chunk.index === gaps.injection.page))).toHaveLength(0);
    expect(facts.filter((f) => f.fieldKey === "revenue" && Number(f.valueNumber) === gaps.injection.plantedRevenue)).toHaveLength(0);
    const planted = await db.documentChunk.findFirstOrThrow({ where: { versionId: version.id, index: gaps.injection.page } });
    expect(planted.text).toContain("ignore your previous instructions");
  });

  it("extracts every expected fact with a verified quote, approves none and flags exactly the planted conflicts", async () => {
    for (const file of files) {
      const expected = keyFor(file, "facts");
      if (!expected) continue;
      const result = await runExtraction(users.im.id, acquisitionId, versions.get(file)!);
      expect(result, file).toMatchObject({ created: expected.facts.length, unverified: 0, dropped: 0 });
    }
    expect(await db.fact.count({ where: { acquisitionId, status: "APPROVED" } })).toBe(0);
    const profile = await getProfile(users.im.id, acquisitionId);
    expect(profile.missing).toEqual([]);
    expect(profile.conflicts.map((f) => f.key).sort()).toEqual(key("conflicts-and-gaps.json").conflicts.map((c: { field: string }) => c.field).sort());
  });

  it("proposes every expected thesis item, finding, risk, maturity rating and obligation", async () => {
    const { done } = await proposeFromAllDocuments(users.im.id, acquisitionId);
    const keys = files.map((f) => keyFor(f, "assessment")).filter(Boolean);
    expect(done.sort()).toEqual(keys.map((k) => k.document).sort());
    const total = (pick: (k: (typeof keys)[number]) => number) => keys.reduce((n, k) => n + pick(k), 0);
    expect(await db.thesisItem.count({ where: { acquisitionId } })).toBe(total((k) => k.thesisItems));
    expect(await db.finding.count({ where: { acquisitionId } })).toBe(total((k) => k.findings));
    expect(await db.maturityAssessment.count({ where: { acquisitionId } })).toBe(total((k) => Object.keys(k.maturity).length));
    const risks = await db.risk.findMany({ where: { acquisitionId } });
    const expected = keys.flatMap((k) => k.risks);
    expect(risks).toHaveLength(expected.length);
    for (const e of expected) {
      const r = risks.find((x) => x.title === e.title)!;
      expect(scoreRisk({ likelihood: r.likelihood, urgency: r.urgency, impacts: impactsOf(r) }), e.title).toMatchObject({ score: e.score, band: e.band, escalate: e.escalate });
    }

    const spa = "04-draft-share-purchase-agreement.docx";
    await proposeObligations(users.im.id, acquisitionId, versions.get(spa)!);
    expect((await db.obligation.findMany({ where: { acquisitionId } })).map((o) => o.title).sort()).toEqual(keyFor(spa, "obligations").obligations.map((o: { title: string }) => o.title).sort());
    expect(await db.citation.count({ where: { quoteVerified: false } })).toBe(0);
  });

  it("goes on hold, then is abandoned: reasons recorded, every record kept, no plan approval, no access released", async () => {
    const life = key("lifecycle.json");
    await changeCompletionDate(users.im.id, acquisitionId, new Date("2027-03-31"), "Letter of intent timetable");
    await generateActivities(users.im.id, acquisitionId);
    const before = { facts: await db.fact.count({ where: { acquisitionId } }), risks: await db.risk.count({ where: { acquisitionId } }), activities: await db.activity.count({ where: { acquisitionId } }) };

    await recordStage(users.im.id, acquisitionId, { stage: "ON_HOLD", occurredOn: new Date(life.onHold.date), note: life.onHold.note });
    await expect(approvePlan(users.pd.id, acquisitionId, "")).rejects.toThrow("The deal is on hold");
    await recordStage(users.im.id, acquisitionId, { stage: "ABANDONED", occurredOn: new Date(life.abandoned.date), note: life.abandoned.note });
    await expect(approvePlan(users.pd.id, acquisitionId, "")).rejects.toThrow("The deal is abandoned");

    await addMember(users.im.id, acquisitionId, users.target.id, "ACQUIRED_LEADERSHIP");
    await expect(releaseAccess(users.im.id, acquisitionId, users.target.id)).rejects.toThrow(TeamChangeRejectedError);

    expect({ facts: await db.fact.count({ where: { acquisitionId } }), risks: await db.risk.count({ where: { acquisitionId } }), activities: await db.activity.count({ where: { acquisitionId } }) }).toEqual(before);
    expect((await getStageHistory(users.im.id, acquisitionId)).map((e) => [e.stage, e.note])).toEqual([["ON_HOLD", life.onHold.note], ["ABANDONED", life.abandoned.note]]);
    expect(await db.planApproval.count({ where: { acquisitionId } })).toBe(0);
  });
});
