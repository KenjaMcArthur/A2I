import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import JSZip from "jszip";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { AccessDeniedError } from "@/security/access";
import { createAcquisition } from "@/modules/acquisitions/service";
import { addMember } from "@/modules/team/service";
import { readPptx } from "@/modules/presentation/read-pptx";
import { checkReturnedDeck, exportDeck, openDeckInPowerPoint } from "@/modules/presentation/service";
import { resetDatabase } from "../support/fixtures";

/** Open in PowerPoint and Check a returned deck (decision D-32). */
let users: Awaited<ReturnType<typeof resetDatabase>>;
let acquisitionId: string;
let folder: string;

beforeEach(async () => {
  users = await resetDatabase();
  acquisitionId = (await createAcquisition(users.im.id, { codeName: "Project Atlas", sector: "HR & Payroll Software", country: "GB", currency: "GBP" })).id;
  folder = await mkdtemp(path.join(os.tmpdir(), "a2ik-decks-"));
  vi.stubEnv("A2IK_DECK_FOLDER", folder);
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(folder, { recursive: true });
});
afterAll(async () => {
  await db.$disconnect();
});

const opened: string[] = [];
const open = async (p: string) => opened.push(p) > 0;
/** The slides' words without the footer, which holds each copy's own reference. */
const words = async (file: Uint8Array) => (await readPptx(file)).slides.map((s) => s.texts.filter((t) => !t.text.startsWith("Synthetic data ·")));

describe("Open in PowerPoint", () => {
  it("saves a new file each time with the same content as the download, opens it, and is audited", async () => {
    const first = await openDeckInPowerPoint(users.im.id, acquisitionId, open);
    const second = await openDeckInPowerPoint(users.im.id, acquisitionId, open);
    expect(opened).toEqual([first.fullPath, second.fullPath]);
    expect(await readdir(folder)).toHaveLength(2);
    expect(path.basename(first.fullPath)).toMatch(/^Project-Atlas-deck-not-approved-\d{4}-\d\d-\d\d-\d{4}-A2IK-[0-9A-F]{8}\.pptx$/);

    const download = await exportDeck(users.im.id, acquisitionId);
    expect(await words(await readFile(first.fullPath))).toEqual(await words(download.file));

    const events = await db.auditEvent.findMany({ where: { acquisitionId, action: "deck.opened_in_powerpoint" } });
    expect(events).toHaveLength(2);
    expect(events[0].actorId).toBe(users.im.id);
    expect(events.map((e) => (e.after as { folder: string }).folder)).toEqual([folder, folder]);
  });

  it("is refused for someone who isn't on the acquisition, and saves nothing", async () => {
    await expect(openDeckInPowerPoint(users.outsider.id, acquisitionId, open)).rejects.toThrow(AccessDeniedError);
    expect(await readdir(folder)).toHaveLength(0);
  });
});

describe("Check a returned deck", () => {
  async function edited(file: Buffer) {
    const zip = await JSZip.loadAsync(file);
    const slide = await zip.file("ppt/slides/slide1.xml")!.async("string");
    zip.file("ppt/slides/slide1.xml", slide.replace("</p:spTree>", "<p:sp><p:txBody><a:p><a:r><a:t>Revenue is £99m</a:t></a:r></a:p></p:txBody></p:sp></p:spTree>"));
    return zip.generateAsync({ type: "nodebuffer" });
  }

  it("lists the edit, records only that a check was made, and changes nothing else", async () => {
    const { file } = await exportDeck(users.im.id, acquisitionId);
    const counts = () => Promise.all([db.fact.count(), db.deckSlideSetting.count(), db.document.count(), db.deckCopy.count(), db.deckApproval.count()]);
    const before = await counts();
    const result = await checkReturnedDeck(users.im.id, acquisitionId, "edited.pptx", await edited(file));
    expect(result.changes).toEqual([{ slide: 1, kind: "added", where: null, sent: null, now: "Revenue is £99m", figure: true }]);
    expect(result).toMatchObject({ missingSlides: [], addedSlides: 0, sentBy: "Test im", versionLabel: "Not an approved version" });
    expect(await counts()).toEqual(before);
    expect(await db.auditEvent.count({ where: { acquisitionId, action: "deck.returned_checked" } })).toBe(1);
  });

  it("is only for Integration Managers and Portfolio Directors", async () => {
    await addMember(users.im.id, acquisitionId, users.lead.id, "FUNCTIONAL_LEAD");
    const { file } = await exportDeck(users.im.id, acquisitionId);
    await expect(checkReturnedDeck(users.lead.id, acquisitionId, "edited.pptx", file)).rejects.toThrow(AccessDeniedError);
    await expect(checkReturnedDeck(users.outsider.id, acquisitionId, "edited.pptx", file)).rejects.toThrow(AccessDeniedError);
  });

  it("doesn't recognise another acquisition's deck, and says nothing about it", async () => {
    const other = (await createAcquisition(users.im.id, { codeName: "Project Birch", sector: "Payments", country: "GB", currency: "GBP" })).id;
    const { file } = await exportDeck(users.im.id, other);
    await expect(checkReturnedDeck(users.im.id, acquisitionId, "edited.pptx", file)).rejects.toThrow("doesn't recognise this file");
    await expect(checkReturnedDeck(users.im.id, acquisitionId, "edited.xlsx", file)).rejects.toThrow("ends in .pptx");
  });
});
