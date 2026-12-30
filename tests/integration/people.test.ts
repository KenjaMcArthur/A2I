import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { LlmProvider } from "@/ai";
import { FixtureProvider } from "@/ai/fixture";
import { db } from "@/lib/db";
import { createAcquisition } from "@/modules/acquisitions/service";
import { buildCorpus } from "@/modules/advisor/corpus";
import { getBoard } from "@/modules/board/queries";
import { getMyActions } from "@/modules/collaboration/service";
import { deleteDocument, getDocumentDeletion } from "@/modules/documents/delete";
import { openOriginal } from "@/modules/documents/originals";
import { listDocuments, uploadDocument } from "@/modules/documents/service";
import { getDecisionRegister } from "@/modules/governance/register";
import { getGates } from "@/modules/planning/gates";
import { generateActivities } from "@/modules/planning/plan";
import { assignCheck, recordAnswer, reopenCheck, startEmploymentChecks } from "@/modules/people/checks";
import { getPeople } from "@/modules/people/queries";
import { decideRetention, proposeRetention } from "@/modules/people/retention";
import { addKeyRole, proposeKeyRoles, rejectKeyRole, saveKeyRole, type KeyRoleValues } from "@/modules/people/roles";
import { addMember, changeRole, setDocumentConfidentiality } from "@/modules/team/service";
import { resetDatabase } from "../support/fixtures";

const docs = path.join(process.cwd(), "test-data/project-brij/synthetic-documents");
const ai = new FixtureProvider();
const ORG = "13-organisation-chart.docx";
const TALKS = "14-management-interviews.docx";
const HR = "19-hr-overview.docx";

let users: Awaited<ReturnType<typeof resetDatabase>>;
let id: string;
/** `outsider` plays the HR lead; `target` stays off the deal. */
let hr: string;

beforeEach(async () => {
  users = await resetDatabase();
  hr = users.outsider.id;
  id = (await createAcquisition(users.im.id, { codeName: "Project Brij", sector: "Retail Software", country: "GB", currency: "GBP" })).id;
  await addMember(users.im.id, id, users.pd.id, "PORTFOLIO_DIRECTOR");
  await addMember(users.im.id, id, users.lead.id, "FUNCTIONAL_LEAD");
  await addMember(users.im.id, id, hr, "HR_LEAD");
});
afterAll(async () => {
  await db.$disconnect();
});

async function upload(file: string, people = true) {
  const { version } = await uploadDocument(users.im.id, id, { title: file, fileName: file, data: new Uint8Array(readFileSync(path.join(docs, file))) });
  if (people) await setDocumentConfidentiality(users.im.id, id, version.documentId, "PEOPLE");
  return version;
}
const read = async (file: string) => proposeKeyRoles(hr, id, (await upload(file)).id, ai);
const named = async (title: string) => (await getPeople(hr, id)).roles.find((r) => r.title === title)!;
const values = (over: Partial<KeyRoleValues> = {}): KeyRoleValues => ({ title: "Payroll lead", workstream: "WS04", holderName: null, vacant: false, critical: true, why: "Runs payroll alone", noticeMonths: 1, standIn: null, leavesAfterMonths: null, handoverMonths: 2, retention: "UNKNOWN", ...over });
const statement = { kind: "statement" as const, statedBy: "Operations Director", statedOn: new Date("2026-12-01") };
const approveAll = async () => {
  for (const r of (await getPeople(hr, id)).roles) await saveKeyRole(hr, id, r.id);
};

describe("key roles from documents", () => {
  it("builds the CTO's critical gap from two Brij documents, every quote verified, none approved", async () => {
    expect(await read(ORG)).toEqual({ added: 3, extended: 0, alreadyApproved: 0, dropped: 0, unverified: 0 });
    expect(await read(TALKS)).toEqual({ added: 0, extended: 2, alreadyApproved: 0, dropped: 0, unverified: 0 });
    expect(await read(HR)).toEqual({ added: 1, extended: 1, alreadyApproved: 0, dropped: 0, unverified: 0 });
    const cto = await named("Chief Technology Officer");
    expect(cto).toMatchObject({ status: "PROPOSED", holderName: "Owen Hartley", critical: true, leavesAfterMonths: 9, handoverMonths: 6, standIn: null, gaps: ["Nobody is named to stand in."], timing: "The handover must start within 3 months of completion." });
    expect(cto.citations).toHaveLength(4);
    expect(await db.citation.count({ where: { quoteVerified: false } })).toBe(0);
    expect((await getPeople(hr, id)).summary).toMatchObject({ approved: 0, waiting: 4, criticalGaps: 0 });
    await saveKeyRole(hr, id, cto.id);
    expect((await getPeople(hr, id)).summary).toMatchObject({ approved: 1, criticalGaps: 1 });
  });

  it("reading a document again changes nothing, and never touches an approved role", async () => {
    const v = await upload(TALKS);
    await proposeKeyRoles(hr, id, v.id, ai);
    await saveKeyRole(hr, id, (await named("Chief Technology Officer")).id);
    expect(await proposeKeyRoles(hr, id, v.id, ai)).toMatchObject({ added: 0, extended: 1, alreadyApproved: 1 });
    const { roles } = await getPeople(hr, id);
    expect(roles).toHaveLength(2);
    expect(roles.map((r) => r.citations.length).sort()).toEqual([1, 2]);
  });

  const answer = (over: object): LlmProvider => ({
    name: "test",
    model: "test",
    generateStructured: async (r) => ({
      data: r.schema.parse({ roles: [{ title: "CTO", workstream: "WS08", holderName: null, vacant: false, critical: true, why: "x", noticeMonths: null, standIn: null, leavesAfterMonths: 9, handoverMonths: null, retention: "UNKNOWN", evidence: [{ section: 3, quote: "I expect to leave about nine months after completion." }], ...over }] }),
      provider: "test",
      model: "test",
      inputTokens: 0,
      outputTokens: 0,
    }),
  });

  it.each([
    ["an invented quote", { evidence: [{ section: 3, quote: "I will leave nine months after the sale" }] }],
    ["a number the quote doesn't hold", { leavesAfterMonths: 3 }],
    ["a name the quote doesn't hold", { holderName: "Owen Hartley" }],
  ])("won't let anyone approve a role with %s", async (_, over) => {
    const v = await upload(TALKS);
    expect(await proposeKeyRoles(hr, id, v.id, answer(over))).toMatchObject({ added: 1, unverified: 1 });
    await expect(saveKeyRole(hr, id, (await named("CTO")).id)).rejects.toThrow(/could not be found/);
  });

  it("drops a role that cites a missing section or an unknown function", async () => {
    const v = await upload(TALKS);
    expect(await proposeKeyRoles(hr, id, v.id, answer({ workstream: "WS99" }))).toMatchObject({ added: 0, dropped: 1 });
    expect(await proposeKeyRoles(hr, id, v.id, answer({ evidence: [{ section: 99, quote: "nine" }] }))).toMatchObject({ added: 0, dropped: 1 });
  });
});

describe("key roles by hand", () => {
  it("marks a management statement, refuses a name in one, and refuses a duplicate", async () => {
    await expect(addKeyRole(hr, id, values({ holderName: "Pat Example" }), statement)).rejects.toThrow(/job role only/);
    await expect(addKeyRole(hr, id, values(), { ...statement, statedBy: " " })).rejects.toThrow(/which job role/);
    await addKeyRole(hr, id, values(), statement);
    await expect(addKeyRole(hr, id, values({ title: "payroll LEAD" }), statement)).rejects.toThrow(/already on the list/);
    expect(await named("Payroll lead")).toMatchObject({ statedBy: "Operations Director", citations: [], status: "PROPOSED" });
  });

  it("checks a quote like any other", async () => {
    const v = await upload(HR);
    const from = (quote: string) => ({ kind: "document" as const, versionId: v.id, quote });
    await expect(addKeyRole(hr, id, values(), from("Payroll is run by one person"))).rejects.toThrow(/weren't found/);
    await addKeyRole(hr, id, values(), from("Notice periods are three months for the founders"));
    expect((await named("Payroll lead")).citations[0].quoteVerified).toBe(true);
  });

  it("needs a reason for a change, keeps the old value in the audit trail, and closes the gap", async () => {
    const role = await addKeyRole(hr, id, values(), statement);
    await saveKeyRole(hr, id, role.id);
    await expect(saveKeyRole(hr, id, role.id, { values: values({ standIn: "Finance manager" }), reason: " " })).rejects.toThrow(/why you changed/);
    await saveKeyRole(hr, id, role.id, { values: values({ standIn: "Finance manager" }), reason: "Agreed on 3 December" });
    expect((await named("Payroll lead")).gaps).toEqual([]);
    const event = await db.auditEvent.findFirstOrThrow({ where: { action: "key_role.updated", entityId: role.id } });
    expect(event).toMatchObject({ actorId: hr, before: { standIn: null }, after: { standIn: "Finance manager", reason: "Agreed on 3 December" } });
    await rejectKeyRole(hr, id, role.id, "Role no longer exists");
    await expect(saveKeyRole(hr, id, role.id)).rejects.toThrow(/already been rejected/);
  });
});

describe("retention offers", () => {
  const offer = (roleIds: string[]) => ({ title: "Leadership offer", terms: "Paid after 12 months", totalCostGbp: 60_000, roleIds });

  it("needs two approved, filled roles; only the Portfolio Director approves; the plan then carries the cost", async () => {
    await read(ORG);
    const [ceo, cto, product] = await Promise.all(["Chief Executive Officer", "Chief Technology Officer", "Head of product"].map(named));
    await expect(proposeRetention(hr, id, offer([ceo.id, cto.id]))).rejects.toThrow(/approved key roles only/);
    await approveAll();
    await expect(proposeRetention(hr, id, offer([ceo.id]))).rejects.toThrow(/one person's pay/);
    await expect(proposeRetention(hr, id, offer([ceo.id, ceo.id]))).rejects.toThrow(/one person's pay/);
    await expect(proposeRetention(hr, id, offer([ceo.id, product.id]))).rejects.toThrow(/nobody to retain/);
    const p = await proposeRetention(hr, id, offer([ceo.id, cto.id]));
    expect(await named("Chief Technology Officer")).toMatchObject({ offer: "PROPOSED" });
    await expect(rejectKeyRole(hr, id, cto.id, "x")).rejects.toThrow(/part of a retention offer/);
    for (const user of [hr, users.im.id]) await expect(decideRetention(user, id, p.id, "APPROVED", "")).rejects.toThrow(/Only a Portfolio Director/);

    await generateActivities(users.im.id, id);
    expect(await db.activity.count({ where: { acquisitionId: id, sourceType: "RETENTION" } })).toBe(0);
    await decideRetention(users.pd.id, id, p.id, "APPROVED", "");
    await expect(decideRetention(users.pd.id, id, p.id, "APPROVED", "")).rejects.toThrow(/already been decided/);
    await generateActivities(users.im.id, id);
    expect(await db.activity.findFirstOrThrow({ where: { acquisitionId: id, sourceType: "RETENTION" } })).toMatchObject({ costGbp: 60_000 });

    await expect(decideRetention(users.pd.id, id, p.id, "REJECTED", " ")).rejects.toThrow(/reason/);
    await decideRetention(users.pd.id, id, p.id, "REJECTED", "Budget changed");
    await generateActivities(users.im.id, id);
    expect(await db.activity.findFirstOrThrow({ where: { acquisitionId: id, sourceType: "RETENTION" } })).toMatchObject({ sourceNoLongerApplies: true });
  });
});

describe("employment checks", () => {
  it("records a specialist's answer, never decides one, and holds gate 1 until all are answered", async () => {
    const gate1 = async () => (await getGates(users.lead.id, id)).gates[0].problems.join(" ");
    expect(await gate1()).toContain("employment checks aren't finished");
    expect(await startEmploymentChecks(hr, id)).toBe(6);
    expect(await startEmploymentChecks(hr, id)).toBe(0);
    const { checks } = await getPeople(hr, id);
    const input = { answer: "TUPE does not apply to the share sale.", answeredBy: "Fictional Law LLP", answeredOn: new Date("2026-12-10") };
    await expect(recordAnswer(hr, id, checks[0].id, { ...input, answeredBy: "" })).rejects.toThrow(/which specialist/);
    await expect(recordAnswer(hr, id, checks[0].id, { ...input, answeredOn: new Date("2999-01-01") })).rejects.toThrow(/future/);
    for (const c of checks) await recordAnswer(hr, id, c.id, input);
    expect(await gate1()).not.toContain("employment checks");
    await expect(recordAnswer(hr, id, checks[0].id, input)).rejects.toThrow(/Reopen it first/);
    await reopenCheck(hr, id, checks[0].id, "The deal is now an asset sale");
    expect(await gate1()).toContain("employment checks aren't finished");
    expect(await db.auditEvent.findFirst({ where: { action: "employment_check.reopened" } })).toMatchObject({ before: { answer: input.answer } });
  });

  it("can be owned only by someone who can open the page, and shows in their actions with a date that follows completion", async () => {
    await startEmploymentChecks(hr, id);
    const [check] = (await getPeople(hr, id)).checks;
    await expect(assignCheck(hr, id, check.id, { ownerId: users.lead.id, dueDay: -10 })).rejects.toThrow(/can open the People page/);
    await assignCheck(hr, id, check.id, { ownerId: hr, dueDay: -10 });
    await db.acquisition.update({ where: { id }, data: { expectedCompletion: new Date("2027-03-31") } });
    expect((await getMyActions(hr)).find((a) => a.key.startsWith("checks"))).toMatchObject({ text: "Get answers to 1 employment check", due: new Date("2027-03-21") });
    await changeRole(users.im.id, id, hr, "FUNCTIONAL_LEAD");
    expect((await db.employmentCheck.findUniqueOrThrow({ where: { id: check.id } })).ownerId).toBeNull();
  });

  it("doesn't apply to a deal outside the UK", async () => {
    await db.acquisition.update({ where: { id }, data: { country: "US" } });
    await expect(startEmploymentChecks(hr, id)).rejects.toThrow(/isn't in the UK/);
    expect((await getGates(users.pd.id, id)).gates[0].problems.join(" ")).not.toContain("employment");
  });
});

describe("who sees and changes People records", () => {
  it("keeps out functional leads, the M&A team, viewers and outsiders, with no trace on the board, in the register or in actions", async () => {
    await read(TALKS);
    await startEmploymentChecks(hr, id);
    await approveAll();
    await addKeyRole(hr, id, values(), statement);
    await db.stageEvent.create({ data: { acquisitionId: id, stage: "SPA_SIGNED", occurredOn: new Date("2026-12-01"), recordedById: users.im.id } });
    for (const role of ["FUNCTIONAL_LEAD", "MA_TEAM", "VIEWER"] as const) {
      await db.acquisitionMember.updateMany({ where: { acquisitionId: id, userId: users.lead.id }, data: { role } });
      await expect(getPeople(users.lead.id, id)).rejects.toThrow("not found");
      await expect(proposeRetention(users.lead.id, id, { title: "x", terms: "x", totalCostGbp: 1, roleIds: [] })).rejects.toThrow("not found");
      const board = await getBoard(users.lead.id, id, new Date("2027-01-01"));
      expect(board.cards.filter((c) => c.kind === "people")).toEqual([]);
      const register = await getDecisionRegister(users.lead.id, id);
      expect(JSON.stringify(register)).not.toMatch(/KeyRole|Chief Technology/);
      expect((await getMyActions(users.lead.id)).filter((a) => a.href.includes("/people"))).toEqual([]);
    }
    await expect(getPeople(users.target.id, id)).rejects.toThrow("not found");
    expect((await getBoard(hr, id, new Date("2027-01-01"))).cards.filter((c) => c.kind === "people").map((c) => c.key)).toEqual(["approve-key-roles", "employment-checks"]);
    expect(JSON.stringify(await getDecisionRegister(hr, id))).toContain("Chief Technology Officer");
  });

  it("lets the Integration Manager edit only while there is no HR lead, and the Portfolio Director never", async () => {
    await expect(addKeyRole(users.im.id, id, values(), statement)).rejects.toThrow(/has an HR lead/);
    await expect(addKeyRole(users.pd.id, id, values(), statement)).rejects.toThrow(/Only the HR lead/);
    await changeRole(users.im.id, id, hr, "VIEWER");
    await addKeyRole(users.im.id, id, values(), statement);
    expect((await getPeople(users.pd.id, id)).roles).toHaveLength(1);
  });

  it("shows the HR lead people documents only, and counts roles drawn from papers they can't open", async () => {
    const secret = await upload("01-letter-of-intent.pdf", false);
    const talks = await upload(TALKS);
    expect((await listDocuments(hr, id)).map((d) => d.title)).toEqual([TALKS]);
    await expect(proposeKeyRoles(hr, id, secret.id, ai)).rejects.toThrow(/Choose a Word or PDF/);
    await proposeKeyRoles(hr, id, talks.id, ai);
    await setDocumentConfidentiality(users.im.id, id, talks.documentId, "CONTROLLED");
    expect(await getPeople(hr, id)).toMatchObject({ roles: [], hiddenRoles: 2 });
    await setDocumentConfidentiality(users.im.id, id, talks.documentId, "PEOPLE");
    await db.stageEvent.create({ data: { acquisitionId: id, stage: "SPA_SIGNED", occurredOn: new Date("2026-12-01"), recordedById: users.im.id } });
    expect((await listDocuments(users.lead.id, id)).map((d) => d.title)).toEqual(["01-letter-of-intent.pdf"]);
  });

  it("keeps People records out of Ask A2IK", async () => {
    await addKeyRole(hr, id, values({ why: "Zebra-marked reason" }), statement);
    await approveAll();
    expect(JSON.stringify(await buildCorpus(users.im.id, id))).not.toContain("Zebra");
  });
});

describe("documents behind key roles", () => {
  it("deleting a document removes the roles that rest on it alone, and an offer left with one role", async () => {
    await read(ORG);
    const talks = await upload(TALKS);
    await proposeKeyRoles(hr, id, talks.id, ai);
    await addKeyRole(hr, id, values(), statement);
    await approveAll();
    const roles = (await getPeople(hr, id)).roles;
    const idOf = (title: string) => roles.find((r) => r.title === title)!.id;
    await proposeRetention(hr, id, { title: "Leaders", terms: "t", totalCostGbp: 60_000, roleIds: [idOf("Chief Technology Officer"), idOf("Payroll lead")] });
    // The CTO is quoted in both documents, so deleting one leaves the role and the offer.
    await deleteDocument(users.im.id, id, talks.id, TALKS);
    expect((await getPeople(hr, id)).packages).toHaveLength(1);
    const org = (await db.documentVersion.findFirstOrThrow({ where: { acquisitionId: id } })).id;
    const warned = (await getDocumentDeletion(users.im.id, id, org))!.groups.map((g) => [g.label, g.rows.length]);
    expect(warned).toEqual([["Key roles", 3], ["Retention offers", 1]]);
    await deleteDocument(users.im.id, id, org, ORG);
    const left = await getPeople(hr, id);
    expect(left.roles.map((r) => r.title)).toEqual(["Payroll lead"]);
    expect(left.packages).toEqual([]);
  });

  it("an HR document's original opens for the HR lead and not for a functional lead", async () => {
    const v = await upload(HR);
    expect(await openOriginal(hr, id, v.id)).not.toBeNull();
    expect(await openOriginal(users.lead.id, id, v.id)).toBeNull();
  });
});
