import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { AccessDeniedError } from "@/security/access";
import { createAcquisition } from "@/modules/acquisitions/service";
import { uploadDocument } from "@/modules/documents/service";
import { runExtraction } from "@/modules/knowledge-base/extraction";
import { approveFact } from "@/modules/knowledge-base/review";
import { addMember } from "@/modules/team/service";
import { readPptx } from "@/modules/presentation/read-pptx";
import { approveDeckVersion, checkReturnedDeck, exportDeck, getStudio, notePresentFigures } from "@/modules/presentation/service";
import { addComment, deleteComment, moveSlide, placeComment, resetOrder, setArrangement, setCommentText, setOwnNotes, setSlidesIncluded, setSlideTitle, setTakeaway } from "@/modules/presentation/slide-edits";
import { StudioError } from "@/modules/presentation/studio-error";
import { resetDatabase } from "../support/fixtures";

/** Writing and arranging slides in the Studio (decision D-37 part 2). */
let users: Awaited<ReturnType<typeof resetDatabase>>;
let deal: string;
const ALL = Array.from({ length: 27 }, (_, i) => i + 1);
const slide = async (n: number, user = users.im.id) => (await getStudio(user, deal)).slides.find((s) => s.number === n)!;

beforeEach(async () => {
  users = await resetDatabase();
  deal = (await createAcquisition(users.im.id, { codeName: "Project Atlas", sector: "HR & Payroll Software", country: "GB", currency: "GBP" })).id;
  await addMember(users.im.id, deal, users.pd.id, "PORTFOLIO_DIRECTOR");
  const file = "03-financial-pack.xlsx";
  const { version } = await uploadDocument(users.im.id, deal, { title: "Financial pack", fileName: file, data: new Uint8Array(readFileSync(path.join(process.cwd(), "test-data/project-atlas/synthetic-documents", file))) });
  await runExtraction(users.im.id, deal, version.id);
  for (const f of await db.fact.findMany({ where: { acquisitionId: deal, status: "PROPOSED", fieldKey: { in: ["revenue", "revenue_growth_pct", "gross_profit", "ebitda", "ebitda_margin_pct"] } } })) await approveFact(users.im.id, deal, f.id);
});
afterAll(async () => {
  await db.$disconnect();
});

/** Every edit a person can make, once. */
async function everyEdit() {
  await setSlideTitle(users.im.id, deal, 5, "A good year");
  await setTakeaway(users.im.id, deal, 5, "Revenue reached {Revenue, FY2025}");
  await setOwnNotes(users.im.id, deal, 5, "Open with growth.");
  await addComment(users.im.id, deal, 5);
  const { id } = await db.deckComment.findFirstOrThrow({ where: { acquisitionId: deal } });
  await setCommentText(users.im.id, deal, id, "Recurring revenue is the base.");
  await placeComment(users.im.id, deal, id, { x: 0.4, y: 0.8, w: 0.5, h: 0.2 });
  await setArrangement(users.im.id, deal, 5, "side");
  await moveSlide(users.im.id, deal, 5, 1);
  await notePresentFigures(users.im.id, deal, 5);
  return id;
}

describe("editing slides", () => {
  it("changes only the deck: every other table stays exactly as it was", async () => {
    const tables = (await db.$queryRaw<{ t: string }[]>`SELECT table_name AS t FROM information_schema.tables WHERE table_schema = 'public' ORDER BY 1`).map((r) => r.t);
    const snapshot = async () => Object.fromEntries(await Promise.all(tables.map(async (t) => [t, JSON.stringify(await db.$queryRawUnsafe(`SELECT md5(coalesce(string_agg(x::text, '|' ORDER BY x::text), '')) AS h FROM "${t}" x`))])));
    const before = await snapshot();
    await everyEdit();
    const after = await snapshot();
    expect(tables.filter((t) => before[t] !== after[t])).toEqual(["AuditEvent", "DeckComment", "DeckSlideSetting"]);
  });

  it("reaches the PowerPoint file, which can still be checked when it comes back", async () => {
    await everyEdit();
    const { file } = await exportDeck(users.im.id, deal);
    const { slides } = await readPptx(file);
    expect(slides.slice(0, 3).map((s) => s.number)).toEqual([5, 1, 2]);
    const words = slides[0].texts.map((t) => t.text);
    expect(words).toEqual(expect.arrayContaining(["A good year", "Revenue reached £5,200,000", "Recurring revenue is the base."]));
    await resetOrder(users.im.id, deal); // the Studio moving on doesn't matter: the check uses the copy that was sent
    expect(await checkReturnedDeck(users.im.id, deal, "deck.pptx", file)).toMatchObject({ changes: [], missingSlides: [], addedSlides: 0 });
    expect((await getStudio(users.im.id, deal)).slides.map((s) => s.number)).toEqual(ALL);
  });

  it("is audited, and the box's owner deal is checked", async () => {
    const id = await everyEdit();
    const other = (await createAcquisition(users.im.id, { codeName: "Project Birch", sector: "Payments", country: "GB", currency: "GBP" })).id;
    await expect(setCommentText(users.im.id, other, id, "Hello")).rejects.toThrow("no longer there");
    await expect(deleteComment(users.im.id, other, id)).rejects.toThrow(StudioError);
    await deleteComment(users.im.id, deal, id);
    const actions = (await db.auditEvent.findMany({ where: { acquisitionId: deal, action: { startsWith: "deck." } }, orderBy: { createdAt: "asc" } })).map((e) => e.action);
    expect(actions).toEqual(["deck.title_edited", "deck.takeaway_edited", "deck.speaker_notes_edited", "deck.layout_chosen", "deck.commentary_added", "deck.commentary_edited", "deck.commentary_moved", "deck.layout_chosen", "deck.slide_moved", "deck.commentary_deleted"]);
  });

  it("is only for Integration Managers and Portfolio Directors", async () => {
    const id = await everyEdit();
    await addMember(users.im.id, deal, users.lead.id, "FUNCTIONAL_LEAD");
    for (const user of [users.lead.id, users.outsider.id]) {
      const tries = [
        setTakeaway(user, deal, 5, "x"), setOwnNotes(user, deal, 5, "x"), addComment(user, deal, 5), setCommentText(user, deal, id, "x"), placeComment(user, deal, id, { x: 0, y: 0, w: 1, h: 1 }),
        deleteComment(user, deal, id), setArrangement(user, deal, 5, "side"), moveSlide(user, deal, 5, null), resetOrder(user, deal), notePresentFigures(user, deal, 5, true),
      ];
      for (const attempt of await Promise.allSettled(tries)) expect(attempt.status === "rejected" && attempt.reason).toBeInstanceOf(AccessDeniedError);
    }
  });

  it("keeps boxes on the slide, and refuses bad input", async () => {
    await addComment(users.im.id, deal, 5);
    expect((await slide(5)).arrangement).toBe("below"); // room made for the first box
    await addComment(users.im.id, deal, 9, "side");
    expect((await slide(9)).arrangement).toBe("side");
    const { id } = await db.deckComment.findFirstOrThrow({ where: { acquisitionId: deal, slideNumber: 5 } });
    await placeComment(users.im.id, deal, id, { x: 5, y: -3, w: 0.5, h: 9 });
    expect(await db.deckComment.findUniqueOrThrow({ where: { id } })).toMatchObject({ x: 0.5, y: 0, w: 0.5, h: 1 });
    await expect(placeComment(users.im.id, deal, id, { x: NaN, y: 0, w: 1, h: 1 })).rejects.toThrow(StudioError);
    await expect(setArrangement(users.im.id, deal, 5, "upside-down")).rejects.toThrow(StudioError);
    await expect(setTakeaway(users.im.id, deal, 5, "x".repeat(201))).rejects.toThrow("200 characters");
    await expect(moveSlide(users.im.id, deal, 28, null)).rejects.toThrow(StudioError);
    for (let i = 0; i < 3; i++) await addComment(users.im.id, deal, 5);
    await expect(addComment(users.im.id, deal, 5)).rejects.toThrow("4 commentary boxes");
  });

  it("moves slides up, down and to the end without changing who wrote what", async () => {
    await setTakeaway(users.im.id, deal, 5, "Good year");
    await moveSlide(users.pd.id, deal, 5, null);
    expect((await getStudio(users.im.id, deal)).slides.map((s) => s.number)).toEqual([...ALL.filter((n) => n !== 5), 5]);
    await moveSlide(users.pd.id, deal, 5, 27);
    expect((await getStudio(users.im.id, deal)).slides.slice(-2).map((s) => s.number)).toEqual([5, 27]);
    expect((await slide(5)).wordsBy).toBe("Test im");
  });
});

describe("approval", () => {
  beforeEach(async () => {
    await setSlidesIncluded(users.im.id, deal, ALL.filter((n) => n !== 5), false);
  });

  it("is refused while a typed figure isn't approved, and goes through once it is", async () => {
    await setTakeaway(users.im.id, deal, 5, "Revenue should reach £6m");
    await expect(approveDeckVersion(users.pd.id, deal, "")).rejects.toThrow("Slide 5: £6m isn't an approved figure on this slide.");
    await setTakeaway(users.im.id, deal, 5, "Revenue reached £5.2m, {Reported EBITDA margin, FY2025} of it profit");
    const s = await slide(5);
    expect(s.problems.length ? s.problems : s.takeaway).toMatch(/^Revenue reached £5.2m, 18% of it profit$/);
    expect(await approveDeckVersion(users.pd.id, deal, "")).toBe("Deck version 1 approved (1 slide).");
  });

  it("goes out of date when words, notes or layout change", async () => {
    const edits = [
      () => setTakeaway(users.im.id, deal, 5, "Good year"),
      () => setOwnNotes(users.im.id, deal, 5, "Smile"),
      () => setArrangement(users.im.id, deal, 5, "side"),
    ];
    for (const edit of edits) {
      await approveDeckVersion(users.pd.id, deal, "");
      expect((await getStudio(users.im.id, deal)).approval?.current).toBe(true);
      await edit();
      expect((await getStudio(users.im.id, deal)).approval?.current).toBe(false);
    }
  });
});

describe("when a figure changes after someone wrote about it", () => {
  it("the inserted figure follows, and the slide asks for another look until the person confirms", async () => {
    await setTakeaway(users.im.id, deal, 5, "Strong: {Revenue, FY2025}");
    await notePresentFigures(users.im.id, deal, 5);
    expect((await slide(5)).changedFigures).toEqual([]);
    const fact = await db.fact.findFirstOrThrow({ where: { acquisitionId: deal, fieldKey: "revenue", period: "FY2025", status: "APPROVED" } });
    await db.fact.update({ where: { id: fact.id }, data: { valueNumber: 5_400_000 } }); // as an approved correction would

    let s = await slide(5);
    expect(s.takeaway).toBe("Strong: £5,400,000");
    expect(s.changedFigures).toEqual(["Revenue, FY2025 was £5,200,000 and is now £5,400,000"]);
    await setOwnNotes(users.im.id, deal, 5, "Smile");
    await notePresentFigures(users.im.id, deal, 5);
    expect((await slide(5)).changedFigures).toHaveLength(1); // saving other words doesn't clear it
    await notePresentFigures(users.im.id, deal, 5, true);
    s = await slide(5);
    expect(s.changedFigures).toEqual([]);
    expect(await db.auditEvent.count({ where: { acquisitionId: deal, action: "deck.wording_confirmed" } })).toBe(1);
  });
});

describe("words on the slides some people see less of", () => {
  it("stay with the people who see everything on them, also in the exported file and the log", async () => {
    await addMember(users.im.id, deal, users.lead.id, "FUNCTIONAL_LEAD");
    for (const n of [15, 26]) {
      await setSlideTitle(users.im.id, deal, n, "Private title");
      await setTakeaway(users.im.id, deal, n, "Private takeaway");
      await addComment(users.im.id, deal, n);
    }
    for (const { id } of await db.deckComment.findMany({ where: { acquisitionId: deal } })) await setCommentText(users.im.id, deal, id, "Private commentary");
    expect((await slide(15)).takeaway).toBe("Private takeaway");
    expect(JSON.stringify(await getStudio(users.lead.id, deal))).not.toContain("Private");
    expect(JSON.stringify(await readPptx((await exportDeck(users.lead.id, deal)).file))).not.toContain("Private");
    expect(JSON.stringify(await db.auditEvent.findMany({ where: { acquisitionId: deal } }))).not.toContain("Private");
  });
});
