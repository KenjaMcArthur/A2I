import { createHash } from "node:crypto";
import { db } from "@/lib/db";
import { EDITOR_ROLES, requireAcquisitionAccess } from "@/security/access";
import type { AcquisitionRole } from "@/generated/prisma/enums";
import { DRAFT, type SlideContent } from "./deck-data";
import { StudioError } from "./studio-error";

/**
 * Presentation Studio (milestone 7 part 2): sections, a person's slide titles, which slides go into exports,
 * review warnings and the Portfolio Director's approval of a deck version (decision D-20).
 * A person can reword a title or leave a slide out; nobody can change what a slide says, which still comes from
 * approved records only. The AI plays no part.
 */
const PD_ONLY: AcquisitionRole[] = ["PORTFOLIO_DIRECTOR"];

/** The PRD's six sections of the 27-slide deck. */
export const SECTIONS = [
  { key: "overview", label: "Acquisition overview", from: 1, to: 4 },
  { key: "assessment", label: "Assessment", from: 5, to: 10 },
  { key: "strategy", label: "Strategy", from: 11, to: 15 },
  { key: "operational", label: "Operational plan", from: 16, to: 19 },
  { key: "growth", label: "Growth", from: 20, to: 24 },
  { key: "decisions", label: "Decisions", from: 25, to: 27 },
] as const;

export const sectionOf = (n: number) => SECTIONS.find((s) => n >= s.from && n <= s.to)!;

export { StudioError };

export type StudioSlide = SlideContent & { codeTitle: string; titleEditedBy: string | null; included: boolean };
type Setting = { slideNumber: number; customTitle: string | null; included: boolean; editorName: string | null };

/** Pure: apply people's titles and include/exclude choices to the code-built slides. */
export function applySettings(slides: SlideContent[], settings: Setting[]): StudioSlide[] {
  const byNumber = new Map(settings.map((s) => [s.slideNumber, s]));
  return slides.map((s) => {
    const set = byNumber.get(s.number);
    const custom = set?.customTitle?.trim() || null;
    return {
      ...s,
      codeTitle: s.title,
      title: custom ?? s.title,
      titleEditedBy: custom ? (set?.editorName ?? "a team member") : null,
      included: set?.included ?? true,
      notes: custom ? [`Title written by ${set?.editorName ?? "a team member"}; the title built from the records was: "${s.title}".`, ...(s.notes ?? [])] : s.notes,
    };
  });
}

/**
 * Pure: a fingerprint of exactly what an export contains (included slides, their titles and every cell).
 * The same records and settings always give the same fingerprint; any change gives a new one.
 */
export function deckHash(slides: StudioSlide[]): string {
  const content = slides
    .filter((s) => s.included)
    .map((s) => ({
      n: s.number,
      t: s.title,
      d: s.isDraft,
      v: s.values.map((v) => [v.fieldKey, v.period, v.display]),
      r: s.table?.rows.map((r) => r.cells),
      f: s.table?.footnote ?? null,
      g: s.gantt?.rows.map((r) => [r.ref, r.title, r.startDay, r.endDay]) ?? null,
    }));
  return createHash("sha256").update(JSON.stringify(content)).digest("hex");
}

export type Warning = { number: number; title: string; tone: "warning" | "info"; message: string };

/** Pure: what a reviewer should know before exporting. */
export function reviewWarnings(slides: StudioSlide[]): Warning[] {
  const out: Warning[] = [];
  for (const s of slides) {
    if (!s.included) continue;
    if (s.isDraft) {
      const placeholders =
        s.values.filter((v) => v.display === DRAFT).length + (s.table?.rows.filter((r) => !r.approved).length ?? 0);
      out.push({
        number: s.number,
        title: s.title,
        tone: "warning",
        message: placeholders ? `Draft: ${placeholders} ${placeholders === 1 ? "item is" : "items are"} missing or waiting for review.` : "Draft: something it depends on still waits for approval.",
      });
    }
    if (s.titleEditedBy) out.push({ number: s.number, title: s.title, tone: "info", message: `Title written by ${s.titleEditedBy}, not built from the records.` });
  }
  const left = slides.filter((s) => !s.included).length;
  if (left) out.push({ number: 0, title: "", tone: "info", message: `${left} ${left === 1 ? "slide is" : "slides are"} left out of exports.` });
  return out;
}

async function loadSettings(acquisitionId: string): Promise<Setting[]> {
  const rows = await db.deckSlideSetting.findMany({ where: { acquisitionId } });
  const names = new Map((await db.user.findMany({ where: { id: { in: rows.map((r) => r.updatedById) } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  return rows.map((r) => ({ slideNumber: r.slideNumber, customTitle: r.customTitle, included: r.included, editorName: names.get(r.updatedById) ?? null }));
}

/** The latest deck approval and whether the current deck still matches it. */
async function approvalState(acquisitionId: string, hash: string) {
  const a = await db.deckApproval.findFirst({ where: { acquisitionId }, orderBy: { version: "desc" } });
  if (!a) return null;
  const by = await db.user.findUnique({ where: { id: a.approvedById }, select: { name: true } });
  return { version: a.version, at: a.createdAt, by: by?.name ?? "Unknown", note: a.note, current: a.contentHash === hash };
}

/** Everything the Studio page and the exports need. `build` makes the code-built slides (service.ts). */
export async function loadStudio(actorId: string, acquisitionId: string, build: () => Promise<SlideContent[]>) {
  const membership = await requireAcquisitionAccess(actorId, acquisitionId);
  const [slides, settings] = await Promise.all([build(), loadSettings(acquisitionId)]);
  const studio = applySettings(slides, settings);
  const hash = deckHash(studio);
  return {
    slides: studio,
    hash,
    warnings: reviewWarnings(studio),
    approval: await approvalState(acquisitionId, hash),
    canEdit: EDITOR_ROLES.includes(membership.role),
    canApprove: membership.role === "PORTFOLIO_DIRECTOR",
  };
}

function checkSlide(n: number) {
  if (!Number.isInteger(n) || n < 1 || n > 27) throw new StudioError("Choose a slide from 1 to 27.");
}

async function audit(acquisitionId: string, actorId: string, action: string, entityId: string, before: object | undefined, after: object) {
  await db.auditEvent.create({ data: { acquisitionId, actorId, action, entityType: "DeckSlideSetting", entityId, before, after } });
}

/** An Integration Manager or Portfolio Director rewords a slide title; an empty title goes back to the built one. */
export async function setSlideTitle(actorId: string, acquisitionId: string, slideNumber: number, title: string) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  checkSlide(slideNumber);
  const text = title.trim().replace(/\s+/g, " ");
  if (text.length > 160) throw new StudioError("Keep the title to 160 characters.");
  const before = await db.deckSlideSetting.findUnique({ where: { acquisitionId_slideNumber: { acquisitionId, slideNumber } } });
  const row = await db.deckSlideSetting.upsert({
    where: { acquisitionId_slideNumber: { acquisitionId, slideNumber } },
    create: { acquisitionId, slideNumber, customTitle: text || null, updatedById: actorId },
    update: { customTitle: text || null, updatedById: actorId },
  });
  await audit(acquisitionId, actorId, text ? "deck.title_edited" : "deck.title_reset", row.id, { slide: slideNumber, title: before?.customTitle ?? null }, { slide: slideNumber, title: text || null });
  return text ? `Slide ${slideNumber} title saved.` : `Slide ${slideNumber} uses the title built from the records again.`;
}

/** An Integration Manager or Portfolio Director chooses which slides go into exports. */
export async function setSlidesIncluded(actorId: string, acquisitionId: string, slideNumbers: number[], included: boolean) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  if (slideNumbers.length === 0) throw new StudioError("Choose at least one slide.");
  slideNumbers.forEach(checkSlide);
  await db.$transaction(
    slideNumbers.map((slideNumber) =>
      db.deckSlideSetting.upsert({
        where: { acquisitionId_slideNumber: { acquisitionId, slideNumber } },
        create: { acquisitionId, slideNumber, included, updatedById: actorId },
        update: { included, updatedById: actorId },
      }),
    ),
  );
  await audit(acquisitionId, actorId, included ? "deck.slides_included" : "deck.slides_excluded", acquisitionId, undefined, { slides: slideNumbers });
  const what = slideNumbers.length === 1 ? `Slide ${slideNumbers[0]}` : `${slideNumbers.length} slides`;
  return included ? `${what} will be exported.` : `${what} left out of exports.`;
}

/**
 * The Portfolio Director approves the deck as it stands. Refused while an included slide is still draft, so an
 * approved version never contains placeholders. Any later change to records, titles or choices makes it out of date.
 */
export async function approveDeck(actorId: string, acquisitionId: string, note: string, build: () => Promise<SlideContent[]>) {
  await requireAcquisitionAccess(actorId, acquisitionId, PD_ONLY);
  const { slides, hash, approval } = await loadStudio(actorId, acquisitionId, build);
  const included = slides.filter((s) => s.included);
  if (included.length === 0) throw new StudioError("Include at least one slide before approving.");
  const drafts = included.filter((s) => s.isDraft).map((s) => s.number);
  if (drafts.length) throw new StudioError(`${drafts.length === 1 ? `Slide ${drafts[0]} is` : `Slides ${drafts.join(", ")} are`} still draft. Approve their records or leave them out first.`);
  if (approval?.current) throw new StudioError(`This version is already approved (version ${approval.version}).`);
  const version = (approval?.version ?? 0) + 1;
  const row = await db.deckApproval.create({ data: { acquisitionId, version, contentHash: hash, slideCount: included.length, approvedById: actorId, note: note.trim().slice(0, 1000) || null } });
  await db.auditEvent.create({ data: { acquisitionId, actorId, action: "deck.approved", entityType: "DeckApproval", entityId: row.id, after: { version, hash, slides: included.map((s) => s.number) } } });
  return `Deck version ${version} approved (${included.length} ${included.length === 1 ? "slide" : "slides"}).`;
}
