import { afterAll, beforeEach, describe, expect, it } from "vitest";
import JSZip from "jszip";
import { db } from "@/lib/db";
import { READING_VERSION } from "@/modules/presentation/template-look";
import { AccessDeniedError } from "@/security/access";
import { createAcquisition, deleteAcquisition } from "@/modules/acquisitions/service";
import { setDeletionLock } from "@/modules/acquisitions/retention";
import { readStoredFile } from "@/modules/documents/storage";
import { exportDeck, getStudio } from "@/modules/presentation/service";
import { chooseTheme, deleteTemplate, getDeckLook, listTemplates, templatePicture, uploadTemplate } from "@/modules/presentation/theme-service";
import { addMember } from "@/modules/team/service";
import { resetDatabase } from "../support/fixtures";
import { sampleTemplate, SECRET } from "../support/sample-template";

let users: Awaited<ReturnType<typeof resetDatabase>>;
let acquisitionId: string;
const newDeal = async (codeName: string) => (await createAcquisition(users.im.id, { codeName, sector: "HR & Payroll Software", country: "GB", currency: "GBP" })).id;

beforeEach(async () => {
  users = await resetDatabase();
  acquisitionId = await newDeal("Project Atlas");
});
afterAll(async () => {
  await db.$disconnect();
});

describe("deck themes (decision D-37)", () => {
  it("starts with no theme chosen; choosing one restyles the export and never changes the deck's fingerprint", async () => {
    expect(await getDeckLook(users.im.id, acquisitionId)).toMatchObject({ chosen: false, look: { key: "a2ik" } });
    const before = (await getStudio(users.im.id, acquisitionId)).hash;
    expect(await chooseTheme(users.im.id, acquisitionId, { themeKey: "boardroom" })).toBe("Boardroom blue");
    expect(await getDeckLook(users.im.id, acquisitionId)).toMatchObject({ chosen: true, look: { key: "boardroom" } });
    expect((await getStudio(users.im.id, acquisitionId)).hash).toBe(before);
    const zip = await JSZip.loadAsync((await exportDeck(users.im.id, acquisitionId)).file);
    expect(await zip.file("ppt/slides/slide1.xml")!.async("string")).toContain("16324F");
    expect(await db.auditEvent.count({ where: { acquisitionId, action: "deck.theme_chosen" } })).toBe(1);
    expect((await db.auditEvent.findFirstOrThrow({ where: { acquisitionId, action: "deck.exported" } })).after).toMatchObject({ theme: "Boardroom blue" });
    await expect(chooseTheme(users.im.id, acquisitionId, { themeKey: "neon" })).rejects.toThrow("one of the themes shown");
  });

  it("keeps an uploaded template encrypted, uses it once chosen, and shows its logo", async () => {
    const file = await sampleTemplate();
    const { id, whyNotFull } = await uploadTemplate(users.im.id, acquisitionId, "Northbridge.potx", file, true);
    expect(whyNotFull).toBeNull();
    expect((await getDeckLook(users.im.id, acquisitionId)).chosen).toBe(false); // not used until chosen
    const row = await db.deckTemplate.findUniqueOrThrow({ where: { id } });
    expect((await readStoredFile(row.storagePath)).equals(file)).toBe(true);

    await chooseTheme(users.im.id, acquisitionId, { templateId: id });
    expect(await getDeckLook(users.im.id, acquisitionId)).toMatchObject({ chosen: true, templateId: id, look: { name: "Northbridge", layout: { part: "ppt/slideLayouts/slideLayout2.xml" } } });
    const zip = await JSZip.loadAsync((await exportDeck(users.im.id, acquisitionId)).file);
    expect(zip.file("ppt/media/image1.png")).not.toBeNull();
    expect(Object.keys(zip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))).toHaveLength(28); // 27 and the cover
    expect(await db.deckCopy.count({ where: { acquisitionId } })).toBe(1);

    expect(await templatePicture(users.im.id, acquisitionId, id, 0)).toMatchObject({ type: "image/png" });
    for (const n of [1, -1, NaN]) expect(await templatePicture(users.im.id, acquisitionId, id, n)).toBeNull();
    expect(await db.document.count({ where: { acquisitionId } })).toBe(0); // never a deal document
    expect(JSON.stringify(row.reading)).not.toContain(SECRET);
  });

  it("reads a template again when an earlier version of A2IK read it", async () => {
    const { id } = await uploadTemplate(users.im.id, acquisitionId, "Northbridge.potx", await sampleTemplate({ complete: true }), true);
    await chooseTheme(users.im.id, acquisitionId, { templateId: id });
    await db.deckTemplate.update({ where: { id }, data: { reading: { version: 1, layouts: [] } } });
    const { look } = await getDeckLook(users.im.id, acquisitionId);
    expect(Object.keys(look.uses!).sort()).toEqual(["content", "cover", "plain", "two"]);
    expect((await db.deckTemplate.findUniqueOrThrow({ where: { id } })).reading).toMatchObject({ version: READING_VERSION });
  });

  it("only editors choose, upload or delete; other deals' templates can't be used or seen", async () => {
    await addMember(users.im.id, acquisitionId, users.lead.id, "FUNCTIONAL_LEAD");
    const file = await sampleTemplate();
    const { id } = await uploadTemplate(users.im.id, acquisitionId, "Northbridge.potx", file, true);
    await expect(uploadTemplate(users.lead.id, acquisitionId, "x.potx", file, true)).rejects.toThrow(AccessDeniedError);
    await expect(chooseTheme(users.lead.id, acquisitionId, { themeKey: "clean" })).rejects.toThrow(AccessDeniedError);
    await expect(deleteTemplate(users.lead.id, acquisitionId, id)).rejects.toThrow(AccessDeniedError);
    await expect(getDeckLook(users.outsider.id, acquisitionId)).rejects.toThrow(AccessDeniedError);
    await expect(listTemplates(users.outsider.id, acquisitionId)).rejects.toThrow(AccessDeniedError);
    await expect(templatePicture(users.outsider.id, acquisitionId, id, 0)).rejects.toThrow(AccessDeniedError);

    const other = await newDeal("Project Brij");
    await expect(chooseTheme(users.im.id, other, { templateId: id })).rejects.toThrow("no longer exists");
    await expect(deleteTemplate(users.im.id, other, id)).rejects.toThrow("no longer exists");
    expect(await templatePicture(users.im.id, other, id, 0)).toBeNull();
  });

  it("refuses an upload without the confirmation, or of the wrong kind", async () => {
    const file = await sampleTemplate();
    await expect(uploadTemplate(users.im.id, acquisitionId, "Northbridge.potx", file, false)).rejects.toThrow("Tick the box");
    await expect(uploadTemplate(users.im.id, acquisitionId, "Northbridge.pptm", file, true)).rejects.toThrow(".pptx or .potx");
    await expect(uploadTemplate(users.im.id, acquisitionId, "big.potx", new Uint8Array(20 * 1024 * 1024 + 1), true)).rejects.toThrow("20 MB");
    expect(await db.deckTemplate.count()).toBe(0);
  });

  it("deleting a template asks for a theme again, and its file goes only when no other deal uses it", async () => {
    const file = await sampleTemplate();
    const other = await newDeal("Project Brij");
    const mine = await uploadTemplate(users.im.id, acquisitionId, "Northbridge.potx", file, true);
    await uploadTemplate(users.im.id, other, "Same file.potx", file, true);
    const { storagePath } = await db.deckTemplate.findUniqueOrThrow({ where: { id: mine.id } });
    await chooseTheme(users.im.id, acquisitionId, { templateId: mine.id });

    await setDeletionLock(users.im.id, acquisitionId, true, "Legal hold");
    await expect(deleteTemplate(users.im.id, acquisitionId, mine.id)).rejects.toThrow("Legal hold");
    await setDeletionLock(users.im.id, acquisitionId, false, "Released");
    await deleteTemplate(users.im.id, acquisitionId, mine.id);
    expect(await getDeckLook(users.im.id, acquisitionId)).toMatchObject({ chosen: false, look: { key: "a2ik" } });
    await expect(readStoredFile(storagePath)).resolves.toBeInstanceOf(Buffer);

    await deleteAcquisition(users.im.id, other, "Project Brij");
    await expect(readStoredFile(storagePath)).rejects.toThrow("missing");
  });
});
