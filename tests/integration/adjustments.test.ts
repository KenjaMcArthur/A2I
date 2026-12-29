import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { LlmProvider } from "@/ai";
import { FixtureProvider } from "@/ai/fixture";
import { db } from "@/lib/db";
import { createAcquisition } from "@/modules/acquisitions/service";
import { findRecord } from "@/modules/collaboration/records";
import { uploadDocument } from "@/modules/documents/service";
import { addAdjustment, approveAdjustment, comparison, getAdjustments, proposeAdjustments, rejectAdjustment } from "@/modules/knowledge-base/adjustments";
import { runExtraction } from "@/modules/knowledge-base/extraction";
import { approveFact } from "@/modules/knowledge-base/review";
import { resetDatabase } from "../support/fixtures";

const pack = path.join(process.cwd(), "test-data/project-brij");
const key = JSON.parse(readFileSync(path.join(pack, "expected-results/09-financial-due-diligence.adjustments.json"), "utf8"));
const ai = new FixtureProvider();
const REPORT = "09-financial-due-diligence.docx";

let users: Awaited<ReturnType<typeof resetDatabase>>;
let acquisitionId: string;
let reportId: string;

async function upload(file: string) {
  const { version } = await uploadDocument(users.im.id, acquisitionId, { title: file, fileName: file, data: new Uint8Array(readFileSync(path.join(pack, "synthetic-documents", file))) });
  return version;
}
const view = () => getAdjustments(users.im.id, acquisitionId);
const named = async (title: string) => (await view()).items.find((i) => i.title.startsWith(title))!;
async function approveFigures() {
  for (const f of ["02-information-memorandum.pdf", "05-three-year-financial-pack.xlsx", "06-balance-sheet-and-cash-flow.xlsx"]) await runExtraction(users.im.id, acquisitionId, (await upload(f)).id);
  await runExtraction(users.im.id, acquisitionId, reportId);
  const facts = await db.fact.findMany({ where: { acquisitionId, period: "FY2026", fieldKey: { in: ["ebitda", "ebitda_supported_adjusted", "ebitda_sellers_adjusted", "net_cash"] } } });
  expect(facts).toHaveLength(4);
  for (const f of facts) await approveFact(users.im.id, acquisitionId, f.id);
}

beforeEach(async () => {
  users = await resetDatabase();
  acquisitionId = (await createAcquisition(users.im.id, { codeName: "Project Bridge", sector: "Retail Software", country: "GB", currency: "GBP" })).id;
  reportId = (await upload(REPORT)).id;
});
afterAll(async () => {
  await db.$disconnect();
});

describe("adjustments and debt-like items (D-30 part 2)", () => {
  it("proposes every item in the answer key with verified quotes, and approves none", async () => {
    expect(await proposeAdjustments(users.im.id, acquisitionId, reportId, ai)).toEqual({ items: 6, dropped: 0, unverified: 0 });
    const { items, totals } = await view();
    const simple = items.map((i) => ({ kind: i.kind, title: i.title, sellers: i.sellersAmount, supported: i.supportedAmount }));
    expect(simple).toHaveLength(key.items.length);
    expect(simple).toEqual(expect.arrayContaining(key.items));
    expect(items.every((i) => i.status === "PROPOSED")).toBe(true);
    expect(totals).toEqual([]);
  });

  it("adds approved items up to the totals the documents state", async () => {
    await approveFigures();
    await proposeAdjustments(users.im.id, acquisitionId, reportId, ai);
    for (const i of (await view()).items) await approveAdjustment(users.im.id, acquisitionId, i.id);
    const { totals, needs } = await view();
    expect(needs).toEqual([]);
    expect(totals.map((t) => [t.label, t.calculation.value, t.stated?.agrees ?? null, t.waiting])).toEqual([
      ["Adjusted EBITDA, supported by diligence", key.stated.supportedAdjustedEbitda, true, 0],
      ["Adjusted EBITDA, sellers", key.stated.sellersAdjustedEbitda, true, 0],
      ["Net cash after debt-like items", key.stated.netCashAfterDebtLike, null, 0],
    ]);
  });

  it("says when a total differs from the one stated, and never changes the approved fact", async () => {
    await approveFigures();
    await proposeAdjustments(users.im.id, acquisitionId, reportId, ai);
    const pay = await named("Founder pay");
    await expect(approveAdjustment(users.im.id, acquisitionId, pay.id, { supportedAmount: 40_000, note: " " })).rejects.toThrow(/why you changed/);
    await approveAdjustment(users.im.id, acquisitionId, pay.id, { supportedAmount: 40_000, note: "Three quotes for a replacement" });
    await approveAdjustment(users.im.id, acquisitionId, (await named("One-off legal")).id);
    const t = (await view()).totals[0];
    expect(t).toMatchObject({ waiting: 1, calculation: { value: 1_248_000 }, stated: { agrees: false } });
    expect(comparison(t)).toBe("Stated by diligence: £1,258,000, which is £10,000 more than these items add up to.");
    expect(Number((await db.fact.findFirstOrThrow({ where: { acquisitionId, fieldKey: "ebitda_supported_adjusted" } })).valueNumber)).toBe(1_258_000);
    const event = await db.auditEvent.findFirstOrThrow({ where: { acquisitionId, action: "adjustment.edited_and_approved" } });
    expect(event).toMatchObject({ actorId: users.im.id, before: { supportedAmount: 50_000 }, after: { supportedAmount: 40_000, note: "Three quotes for a replacement" } });
  });

  it("asks for reported EBITDA instead of working from a figure nobody approved", async () => {
    await proposeAdjustments(users.im.id, acquisitionId, reportId, ai);
    await approveAdjustment(users.im.id, acquisitionId, (await named("One-off legal")).id);
    expect(await view()).toMatchObject({ totals: [], needs: ["Approve reported EBITDA for FY2026 to see adjusted EBITDA."] });
  });

  it("rejects with a reason, can take back an approval, and records both", async () => {
    await proposeAdjustments(users.im.id, acquisitionId, reportId, ai);
    const legal = await named("One-off legal");
    await approveAdjustment(users.im.id, acquisitionId, legal.id);
    await expect(approveAdjustment(users.im.id, acquisitionId, legal.id)).rejects.toThrow(/already been reviewed/);
    await expect(rejectAdjustment(users.im.id, acquisitionId, legal.id, " ")).rejects.toThrow(/reason/);
    await rejectAdjustment(users.im.id, acquisitionId, legal.id, "Approved by mistake");
    await expect(rejectAdjustment(users.im.id, acquisitionId, legal.id, "again")).rejects.toThrow(/already been rejected/);
    const actions = (await db.auditEvent.findMany({ where: { acquisitionId, entityId: legal.id }, orderBy: { createdAt: "asc" } })).map((e) => e.action);
    expect(actions).toEqual(["adjustment.approved", "adjustment.rejected"]);
  });

  it("reading again replaces unreviewed proposals and leaves decisions alone", async () => {
    await proposeAdjustments(users.im.id, acquisitionId, reportId, ai);
    await approveAdjustment(users.im.id, acquisitionId, (await named("One-off legal")).id);
    await proposeAdjustments(users.im.id, acquisitionId, reportId, ai);
    const { items } = await view();
    expect(items.filter((i) => i.status === "APPROVED")).toHaveLength(1);
    expect(items.filter((i) => i.title.startsWith("Founder pay"))).toHaveLength(1);
  });
});

describe("adding an item by hand", () => {
  const item = () => ({ kind: "ADJUSTMENT" as const, title: "Capitalised development", period: "FY2026", sellersAmount: null, supportedAmount: -420_000, reason: "Treat as a running cost", versionId: reportId, quote: "The Company capitalised £420,000 of development cost in FY2026." });

  it("starts as a proposal, with the quote found in the document", async () => {
    await addAdjustment(users.im.id, acquisitionId, item());
    const [added] = (await view()).items;
    expect(added).toMatchObject({ status: "PROPOSED", supportedAmount: -420_000, runId: null });
    expect(added.citations[0]).toMatchObject({ quoteVerified: true, locator: "Section 3: 2. Quality of earnings" });
    expect(await db.auditEvent.count({ where: { acquisitionId, action: "adjustment.added" } })).toBe(1);
  });

  it.each([
    ["words that aren't in the document", { quote: "The Company capitalised £420,000 of marketing cost" }, /weren't found/],
    ["an amount that isn't in the quote", { supportedAmount: -430_000 }, /must include the amounts/],
    ["no reason", { reason: " " }, /name and a reason/],
    ["a badly written year", { period: "2026" }, /FY and four digits/],
    ["a negative debt-like item", { kind: "DEBT_LIKE" as const }, /positive amount/],
    ["an amount that isn't a number", { supportedAmount: Number.NaN }, /as numbers/],
  ])("refuses %s", async (_, change, message) => {
    await expect(addAdjustment(users.im.id, acquisitionId, { ...item(), ...change })).rejects.toThrow(message);
    expect(await db.financialItem.count({ where: { acquisitionId } })).toBe(0);
  });

  it("refuses a document from another acquisition", async () => {
    const other = await createAcquisition(users.im.id, { codeName: "Project Other", sector: "Retail Software", country: "GB", currency: "GBP" });
    await expect(addAdjustment(users.im.id, other.id, item())).rejects.toThrow(/Choose the document/);
  });
});

describe("safety", () => {
  const answer = (over: object): LlmProvider => ({
    name: "test",
    model: "test",
    generateStructured: async (r) => ({
      data: r.schema.parse({ items: [{ kind: "ADJUSTMENT", title: "One-off legal costs", period: "FY2026", sellersAmount: 60_000, supportedAmount: 60_000, reason: "Invoices", evidence: [{ section: 3, quote: "One-off legal costs £60,000 £60,000 Supported by invoices" }], ...over }] }),
      provider: "test",
      model: "test",
      inputTokens: 0,
      outputTokens: 0,
    }),
  });

  it.each([
    ["an invented quote", { evidence: [{ section: 3, quote: "Legal costs of £60,000 were one-off" }] }],
    ["an amount the quote doesn't hold", { supportedAmount: 75_000 }],
  ])("won't let anyone approve a proposal with %s", async (_, over) => {
    expect(await proposeAdjustments(users.im.id, acquisitionId, reportId, answer(over))).toMatchObject({ items: 1, unverified: 1 });
    await expect(approveAdjustment(users.im.id, acquisitionId, (await view()).items[0].id)).rejects.toThrow(/could not be found/);
  });

  it("drops a proposal that cites a section that doesn't exist", async () => {
    expect(await proposeAdjustments(users.im.id, acquisitionId, reportId, answer({ evidence: [{ section: 99, quote: "x £60,000" }] }))).toMatchObject({ items: 0, dropped: 1 });
  });

  it("keeps outsiders out, and functional leads from changing anything or seeing a restricted report", async () => {
    await proposeAdjustments(users.im.id, acquisitionId, reportId, ai);
    const legal = await named("One-off legal");
    await expect(getAdjustments(users.outsider.id, acquisitionId)).rejects.toThrow("not found");
    await db.acquisitionMember.create({ data: { acquisitionId, userId: users.lead.id, role: "FUNCTIONAL_LEAD" } });
    await expect(approveAdjustment(users.lead.id, acquisitionId, legal.id)).rejects.toThrow("not found");
    await expect(rejectAdjustment(users.lead.id, acquisitionId, legal.id, "x")).rejects.toThrow("not found");
    await expect(proposeAdjustments(users.lead.id, acquisitionId, reportId, ai)).rejects.toThrow("not found");
    expect(await getAdjustments(users.lead.id, acquisitionId)).toMatchObject({ items: [], totals: [], needs: [], documents: [] });

    await db.stageEvent.create({ data: { acquisitionId, stage: "SPA_SIGNED", occurredOn: new Date("2026-12-01"), recordedById: users.im.id } });
    expect((await getAdjustments(users.lead.id, acquisitionId)).items).toHaveLength(6);
    expect(await findRecord(acquisitionId, "adjustment", legal.id, ["SHARED", "CONTROLLED"])).toMatchObject({ title: "One-off legal costs" });
    await db.document.updateMany({ where: { acquisitionId }, data: { confidentiality: "RESTRICTED" } });
    expect((await getAdjustments(users.lead.id, acquisitionId)).items).toEqual([]);
    expect(await findRecord(acquisitionId, "adjustment", legal.id, ["SHARED", "CONTROLLED"])).toBeNull();
  });
});
