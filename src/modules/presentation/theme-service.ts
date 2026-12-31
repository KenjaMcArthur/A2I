import { db } from "@/lib/db";
import { requireDeletable } from "@/modules/acquisitions/retention";
import { deleteFileIfUnused } from "@/modules/documents/file-use";
import { readStoredFile, storeFile } from "@/modules/documents/storage";
import { EDITOR_ROLES, requireAcquisitionAccess } from "@/security/access";
import type { DeckStyle } from "./build-pptx";
import type { LayoutUse, Look } from "./look";
import { MAX_TEMPLATE_BYTES, PptxPackage } from "./pptx-package";
import { readTemplate } from "./read-template";
import { StudioError } from "./studio-error";
import { matchLayouts, READING_VERSION, templateLook, type TemplateReading } from "./template-look";
import { defaultLook, standardLook } from "./themes";

/**
 * Choosing the deck's theme and keeping uploaded templates (decision D-37). A theme changes how the deck looks and
 * never what it says, so changing it doesn't make an approved version out of date; the audit log records it.
 */
const MAX_TEMPLATES = 10;

/** What A2IK read from a template. One read by an earlier version of A2IK is read again from its file, once. */
async function readingOf(row: { id: string; storagePath: string; reading: unknown }): Promise<TemplateReading> {
  const kept = row.reading as TemplateReading;
  if (kept.version === READING_VERSION) return kept;
  const reading = await readTemplate(await readStoredFile(row.storagePath));
  await db.deckTemplate.update({ where: { id: row.id }, data: { reading } });
  return reading;
}

/** The deck's current look. `chosen` is false until someone has picked a theme, or after the chosen template is deleted. */
export async function getDeckLook(actorId: string, acquisitionId: string): Promise<{ look: Look; chosen: boolean; templateId: string | null }> {
  await requireAcquisitionAccess(actorId, acquisitionId);
  const row = await db.deckTheme.findUnique({ where: { acquisitionId }, include: { template: true } });
  if (row?.template) {
    return { look: templateLook(nameOf(row.template.fileName), await readingOf(row.template)), chosen: true, templateId: row.template.id };
  }
  const look = row && standardLook(row.themeKey);
  return { look: look || defaultLook(), chosen: Boolean(look), templateId: null };
}

/** The look plus the template file itself, for building a PowerPoint file. */
export async function getDeckStyle(actorId: string, acquisitionId: string): Promise<DeckStyle> {
  const { look, templateId } = await getDeckLook(actorId, acquisitionId);
  if (!templateId || !look.layout) return { look };
  const template = await db.deckTemplate.findUniqueOrThrow({ where: { id: templateId } });
  return { look, template: { file: await readStoredFile(template.storagePath), scale: (await readingOf(template)).scale } };
}

const nameOf = (fileName: string) => fileName.replace(/\.(pptx|potx)$/i, "");

/** What the theme choice shows about a template: how its slides will look, and which layout each kind of slide gets. */
function templateChoice(id: string, name: string, r: TemplateReading) {
  const matches = Object.entries(matchLayouts(r.layouts)).map(([use, l]) => ({ use: use as LayoutUse, layout: l.name, notShown: l.notShown }));
  const look = templateLook(name, r);
  return { id, name, look, matches, whyNotFull: r.whyNotFull };
}
export type TemplateChoice = ReturnType<typeof templateChoice>;

/** The templates uploaded for this deal, newest first, for the theme choice. */
export async function listTemplates(actorId: string, acquisitionId: string) {
  await requireAcquisitionAccess(actorId, acquisitionId);
  const rows = await db.deckTemplate.findMany({ where: { acquisitionId }, orderBy: { createdAt: "desc" } });
  return Promise.all(rows.map(async (r) => templateChoice(r.id, nameOf(r.fileName), await readingOf(r))));
}

async function audit(acquisitionId: string, actorId: string, action: string, entityId: string, after: object) {
  await db.auditEvent.create({ data: { acquisitionId, actorId, action, entityType: "DeckTheme", entityId, after } });
}

/** Read a template and keep it, encrypted. It isn't used until someone chooses it. */
export async function uploadTemplate(actorId: string, acquisitionId: string, fileName: string, data: Uint8Array, mayUse: boolean) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  if (!mayUse) throw new StudioError("Tick the box to confirm you may use this template here.");
  const extension = fileName.match(/\.(pptx|potx)$/i)?.[1].toLowerCase();
  if (!extension) throw new StudioError("Choose a PowerPoint template that ends in .pptx or .potx.");
  if (data.length > MAX_TEMPLATE_BYTES) throw new StudioError("The template is larger than 20 MB.");
  if ((await db.deckTemplate.count({ where: { acquisitionId } })) >= MAX_TEMPLATES) throw new StudioError(`This deal already has ${MAX_TEMPLATES} templates. Delete one first.`);
  const reading = await readTemplate(data);
  const { storagePath, sha256 } = await storeFile(data, extension);
  const row = await db.deckTemplate.create({ data: { acquisitionId, fileName: fileName.slice(0, 200), storagePath, reading, uploadedById: actorId } });
  await audit(acquisitionId, actorId, "deck.template_uploaded", row.id, { fileName: row.fileName, sha256, confirmedMayUse: true });
  return { id: row.id, name: nameOf(row.fileName), whyNotFull: reading.whyNotFull };
}

export async function chooseTheme(actorId: string, acquisitionId: string, choice: { themeKey: string } | { templateId: string }) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  let data: { themeKey: string; templateId: string | null };
  let name: string;
  if ("templateId" in choice) {
    const template = await db.deckTemplate.findFirst({ where: { id: choice.templateId, acquisitionId } });
    if (!template) throw new StudioError("This template no longer exists. Choose another theme.");
    data = { themeKey: "template", templateId: template.id };
    name = nameOf(template.fileName);
  } else {
    const look = standardLook(choice.themeKey);
    if (!look) throw new StudioError("Choose one of the themes shown.");
    data = { themeKey: look.key, templateId: null };
    name = look.name;
  }
  await db.deckTheme.upsert({ where: { acquisitionId }, create: { acquisitionId, ...data, updatedById: actorId }, update: { ...data, updatedById: actorId } });
  await audit(acquisitionId, actorId, "deck.theme_chosen", acquisitionId, { ...data, name });
  return name;
}

export async function deleteTemplate(actorId: string, acquisitionId: string, templateId: string) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  const template = await db.deckTemplate.findFirst({ where: { id: templateId, acquisitionId } });
  if (!template) throw new StudioError("This template no longer exists.");
  await db.$transaction(async (tx) => {
    await requireDeletable(tx, acquisitionId);
    await tx.deckTemplate.delete({ where: { id: template.id } });
    await tx.auditEvent.create({ data: { acquisitionId, actorId, action: "deck.template_deleted", entityType: "DeckTheme", entityId: template.id, before: { fileName: template.fileName } } });
  });
  await deleteFileIfUnused(template.storagePath);
  return `Deleted the template "${nameOf(template.fileName)}".`;
}

/** One picture from a template (such as its logo), for the slide on screen. Null when there is no such picture. */
export async function templatePicture(actorId: string, acquisitionId: string, templateId: string, picture: number) {
  await requireAcquisitionAccess(actorId, acquisitionId);
  const template = await db.deckTemplate.findFirst({ where: { id: templateId, acquisitionId } });
  const wanted = template && (await readingOf(template)).pictures[picture];
  if (!wanted) return null;
  const pkg = await PptxPackage.open(await readStoredFile(template.storagePath));
  return { data: await pkg.bytes(wanted.part), type: wanted.type };
}
