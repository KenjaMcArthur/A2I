import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { createAcquisition } from "@/modules/acquisitions/service";
import { uploadDocument } from "@/modules/documents/service";
import { addMember, setDocumentConfidentiality } from "@/modules/team/service";
import { addComment, CollaborationError, completeReview, getDiscussion, getMyActions, listNotifications, openNotification, requestReview, unreadNotificationCount } from "@/modules/collaboration/service";
import { resetDatabase } from "../support/fixtures";

let users: Awaited<ReturnType<typeof resetDatabase>>;
let acquisitionId: string;
let factId: string;

beforeEach(async () => {
  users = await resetDatabase();
  acquisitionId = (await createAcquisition(users.im.id, { codeName: "Project Atlas", sector: "HR & Payroll Software", country: "GB", currency: "GBP" })).id;
  const data = readFileSync(path.join(process.cwd(), "test-data/project-atlas/synthetic-documents/02-information-memorandum.pdf"));
  const { document, version } = await uploadDocument(users.im.id, acquisitionId, { title: "IM", fileName: "im.pdf", data });
  await setDocumentConfidentiality(users.im.id, acquisitionId, document.id, "SHARED");
  const chunk = await db.documentChunk.findFirstOrThrow({ where: { versionId: version.id, index: 1 } });
  factId = (
    await db.fact.create({
      data: { acquisitionId, fieldKey: "company_name", valueText: "Atlas Payroll Ltd", evidence: { create: { chunkId: chunk.id, quote: chunk.text.slice(0, 20), quoteVerified: true } } },
    })
  ).id;
  await addMember(users.im.id, acquisitionId, users.pd.id, "PORTFOLIO_DIRECTOR");
  await addMember(users.im.id, acquisitionId, users.lead.id, "FUNCTIONAL_LEAD");
});

afterAll(async () => {
  await db.$disconnect();
});

describe("comments and mentions", () => {
  it("notifies only the people mentioned, and only people who can see the record can be mentioned", async () => {
    await addComment(users.im.id, acquisitionId, "fact", factId, "Is this the legal name? @Test pd", [users.pd.id]);
    expect(await unreadNotificationCount(users.pd.id)).toBe(1);
    expect(await unreadNotificationCount(users.lead.id)).toBe(0);
    const [n] = await listNotifications(users.pd.id);
    expect(n.text).toBe('Test im mentioned you on fact "company name: Atlas Payroll Ltd"');
    expect(await openNotification(users.pd.id, n.id)).toBe(`/acquisitions/${acquisitionId}/records/fact/${factId}`);
    expect(await unreadNotificationCount(users.pd.id)).toBe(0);
    // Someone else's notification can't be opened.
    expect(await openNotification(users.lead.id, n.id)).toBeNull();

    // Once the document is controlled (before SPA), the lead can't see the fact, so can't be mentioned or open it.
    const doc = await db.document.findFirstOrThrow({ where: { acquisitionId } });
    await setDocumentConfidentiality(users.im.id, acquisitionId, doc.id, "CONTROLLED");
    await expect(addComment(users.im.id, acquisitionId, "fact", factId, "FYI", [users.lead.id])).rejects.toBeInstanceOf(CollaborationError);
    await expect(getDiscussion(users.lead.id, acquisitionId, "fact", factId)).rejects.toBeInstanceOf(CollaborationError);
    expect((await getDiscussion(users.im.id, acquisitionId, "fact", factId)).people.map((p) => p.name)).toEqual(["Test pd"]);

    // Outsiders and empty comments are refused.
    await expect(addComment(users.outsider.id, acquisitionId, "fact", factId, "Hi", [])).rejects.toThrow();
    await expect(addComment(users.im.id, acquisitionId, "fact", factId, "   ", [])).rejects.toThrow(/Write a comment/);
  });
});

describe("review requests and My actions", () => {
  it("puts a review in the reviewer's actions until they mark it done, then tells the requester", async () => {
    await requestReview(users.im.id, acquisitionId, "fact", factId, { assigneeId: users.lead.id, dueOn: new Date("2027-01-10"), note: "Check the name" });
    const actions = await getMyActions(users.lead.id);
    expect(actions.map((a) => a.text)).toEqual(["Review a fact for Test im"]);
    expect(await unreadNotificationCount(users.lead.id)).toBe(1);

    // The Integration Manager's own list shows the proposed fact; only the person asked can mark it done.
    expect((await getMyActions(users.im.id)).map((a) => a.text)).toEqual(["1 fact waits for review"]);
    const request = await db.reviewRequest.findFirstOrThrow({ where: { acquisitionId } });
    await expect(completeReview(users.pd.id, acquisitionId, request.id, "")).rejects.toBeInstanceOf(CollaborationError);
    await completeReview(users.lead.id, acquisitionId, request.id, "Looks right");

    expect(await getMyActions(users.lead.id)).toEqual([]);
    const [done] = await listNotifications(users.im.id);
    expect(done.text).toBe('Test lead finished reviewing fact "company name: Atlas Payroll Ltd"');
    const audit = (await db.auditEvent.findMany({ where: { acquisitionId, action: { startsWith: "review." } }, orderBy: { createdAt: "asc" } })).map((e) => e.action);
    expect(audit).toEqual(["review.requested", "review.completed"]);
    await expect(requestReview(users.im.id, acquisitionId, "fact", factId, { assigneeId: users.im.id, dueOn: null, note: "" })).rejects.toThrow(/someone else/);
  });
});

describe("My actions for closed deals", () => {
  it("leaves out an abandoned or archived deal's leftover proposals", async () => {
    expect((await getMyActions(users.im.id)).map((a) => a.text)).toEqual(["1 fact waits for review"]);
    await db.acquisition.update({ where: { id: acquisitionId }, data: { stage: "ABANDONED" } });
    expect(await getMyActions(users.im.id)).toEqual([]);
    await db.acquisition.update({ where: { id: acquisitionId }, data: { stage: "ARCHIVED" } });
    expect(await getMyActions(users.im.id)).toEqual([]);
    await db.acquisition.update({ where: { id: acquisitionId }, data: { stage: "ON_HOLD" } });
    expect((await getMyActions(users.im.id)).map((a) => a.text)).toEqual(["1 fact waits for review"]);
  });
});
