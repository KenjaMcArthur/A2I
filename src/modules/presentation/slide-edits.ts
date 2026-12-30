import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { EDITOR_ROLES, requireAcquisitionAccess } from "@/security/access";
import type { SlideComment, SlideContent } from "./deck-data";
import { ARRANGEMENTS } from "./draw-slide";
import { StudioError } from "./studio-error";
import { applySettings, figuresByName, isRestrictedSlide, type Setting } from "./studio";

/**
 * Everything a person can change in the Presentation Studio (decision D-37): words, commentary boxes, layout, order and
 * which slides are in. Only an Integration Manager or Portfolio Director can, and each change is in the audit log.
 * This file writes only DeckSlideSetting and DeckComment, so no edit here can change an approved record.
 */
const SLIDES = 27;
const LIMITS = { title: 160, takeaway: 200, notes: 3000, comment: 600 };
const MAX_COMMENTS = 4;

function checkSlide(n: number) {
  if (!Number.isInteger(n) || n < 1 || n > SLIDES) throw new StudioError(`Choose a slide from 1 to ${SLIDES}.`);
}

async function audit(acquisitionId: string, actorId: string, action: string, entityId: string, before: object | undefined, after: object) {
  await db.auditEvent.create({ data: { acquisitionId, actorId, action, entityType: "DeckSlideSetting", entityId, before, after } });
}
/** What the audit log keeps of someone's words. Slides 15 and 26 are only for some roles, so their words stay out of it. */
const logged = (slideNumber: number, text: string | null) => (text && isRestrictedSlide(slideNumber) ? "(words kept off the log)" : text);

const at = (acquisitionId: string, slideNumber: number) => ({ acquisitionId_slideNumber: { acquisitionId, slideNumber } });

const oneLine = (s: string) => s.trim().replace(/\s+/g, " ");
/** Several lines are fine; at most one empty line in a row. */
const manyLines = (s: string) => s.replace(/\r\n?/g, "\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();

type Field = "customTitle" | "takeaway" | "notes";
async function saveWords(actorId: string, acquisitionId: string, slideNumber: number, field: Field, raw: string, limit: number, name: string) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  checkSlide(slideNumber);
  const text = (field === "notes" ? manyLines(raw) : oneLine(raw)) || null;
  if (text && text.length > limit) throw new StudioError(`Keep the ${name} to ${limit} characters.`);
  const before = await db.deckSlideSetting.findUnique({ where: at(acquisitionId, slideNumber) });
  const data = { [field]: text, updatedById: actorId, wordsById: actorId };
  const row = await db.deckSlideSetting.upsert({ where: at(acquisitionId, slideNumber), create: { acquisitionId, slideNumber, ...data }, update: data });
  const key = name.replace(" ", "_");
  await audit(acquisitionId, actorId, `deck.${key}_${text ? "edited" : "reset"}`, row.id, { slide: slideNumber, [key]: logged(slideNumber, before?.[field] ?? null) }, { slide: slideNumber, [key]: logged(slideNumber, text) });
  return text;
}

/** Rewords a slide title; an empty title goes back to the built one. */
export async function setSlideTitle(actorId: string, acquisitionId: string, slideNumber: number, title: string) {
  const text = await saveWords(actorId, acquisitionId, slideNumber, "customTitle", title, LIMITS.title, "title");
  return text ? `Slide ${slideNumber} title saved.` : `Slide ${slideNumber} uses the title built from the records again.`;
}

/** The one-line takeaway under the title; empty takes it off the slide. */
export async function setTakeaway(actorId: string, acquisitionId: string, slideNumber: number, takeaway: string) {
  const text = await saveWords(actorId, acquisitionId, slideNumber, "takeaway", takeaway, LIMITS.takeaway, "takeaway");
  return text ? "Takeaway saved." : "Takeaway removed.";
}

/** A person's own speaker notes. The list of sources stays below them and can't be changed. */
export async function setOwnNotes(actorId: string, acquisitionId: string, slideNumber: number, notes: string) {
  const text = await saveWords(actorId, acquisitionId, slideNumber, "notes", notes, LIMITS.notes, "speaker notes");
  return text ? "Speaker notes saved." : "Speaker notes removed.";
}

/** Keep a box inside the slide's content area and big enough to read. */
function tidyBox(b: { x: number; y: number; w: number; h: number }) {
  const numbers = [b.x, b.y, b.w, b.h];
  if (!numbers.every(Number.isFinite)) throw new StudioError("That isn't a place on the slide.");
  const limit = (n: number, low: number, high: number) => Math.round(Math.min(high, Math.max(low, n)) * 1000) / 1000;
  const w = limit(b.w, 0.12, 1);
  const h = limit(b.h, 0.08, 1);
  return { x: limit(b.x, 0, 1 - w), y: limit(b.y, 0, 1 - h), w, h };
}

/** Add an empty commentary box. A slide in the standard layout is rearranged to make room for the first one, beside or below the figures. */
export async function addComment(actorId: string, acquisitionId: string, slideNumber: number, room: "side" | "below" = "below") {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  checkSlide(slideNumber);
  const count = await db.deckComment.count({ where: { acquisitionId, slideNumber } });
  if (count >= MAX_COMMENTS) throw new StudioError(`A slide can hold ${MAX_COMMENTS} commentary boxes.`);
  const setting = await db.deckSlideSetting.findUnique({ where: at(acquisitionId, slideNumber) });
  let arrangement = setting?.arrangement ?? null;
  if (count === 0 && !arrangement) {
    arrangement = room;
    await saveArrangement(actorId, acquisitionId, slideNumber, arrangement);
  }
  const place = arrangement === "side" ? { x: 0.71, y: Math.min(0.75, 0.25 * count), w: 0.29, h: 0.24 } : { x: 0.25 * count, y: 0.77, w: count === 0 ? 0.49 : 0.24, h: 0.23 };
  const row = await db.deckComment.create({ data: { id: randomUUID(), acquisitionId, slideNumber, ...tidyBox(place), updatedById: actorId } });
  await audit(acquisitionId, actorId, "deck.commentary_added", row.id, undefined, { slide: slideNumber });
  return "Commentary box added. Type in it on the slide.";
}

async function findComment(acquisitionId: string, id: string) {
  const row = await db.deckComment.findFirst({ where: { id, acquisitionId } });
  if (!row) throw new StudioError("That commentary box is no longer there.");
  return row;
}

export async function setCommentText(actorId: string, acquisitionId: string, id: string, raw: string) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  const before = await findComment(acquisitionId, id);
  const text = manyLines(raw);
  if (text.length > LIMITS.comment) throw new StudioError(`Keep each commentary box to ${LIMITS.comment} characters.`);
  await db.deckComment.update({ where: { id }, data: { text, updatedById: actorId } });
  const n = before.slideNumber;
  await db.deckSlideSetting.upsert({
    where: at(acquisitionId, n),
    create: { acquisitionId, slideNumber: n, updatedById: actorId, wordsById: actorId },
    update: { wordsById: actorId },
  });
  await audit(acquisitionId, actorId, "deck.commentary_edited", id, { slide: n, commentary: logged(n, before.text) }, { slide: n, commentary: logged(n, text) });
  return "Commentary saved.";
}

export async function placeComment(actorId: string, acquisitionId: string, id: string, box: Omit<SlideComment, "id" | "text">) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  const { slideNumber, x, y, w, h } = await findComment(acquisitionId, id);
  const place = tidyBox(box);
  await db.deckComment.update({ where: { id }, data: { ...place, updatedById: actorId } });
  await audit(acquisitionId, actorId, "deck.commentary_moved", id, { slide: slideNumber, x, y, w, h }, { slide: slideNumber, ...place });
  return "Commentary box moved.";
}

export async function deleteComment(actorId: string, acquisitionId: string, id: string) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  const row = await findComment(acquisitionId, id);
  await db.deckComment.delete({ where: { id } });
  await audit(acquisitionId, actorId, "deck.commentary_deleted", id, { slide: row.slideNumber, commentary: logged(row.slideNumber, row.text) }, { slide: row.slideNumber });
  return "Commentary box deleted.";
}

async function saveArrangement(actorId: string, acquisitionId: string, slideNumber: number, arrangement: string | null) {
  const before = await db.deckSlideSetting.findUnique({ where: at(acquisitionId, slideNumber) });
  const row = await db.deckSlideSetting.upsert({
    where: at(acquisitionId, slideNumber),
    create: { acquisitionId, slideNumber, arrangement, updatedById: actorId },
    update: { arrangement },
  });
  await audit(acquisitionId, actorId, "deck.layout_chosen", row.id, { slide: slideNumber, layout: before?.arrangement ?? "standard" }, { slide: slideNumber, layout: arrangement ?? "standard" });
}

/** Choose one of the ready-made layouts. The figures stay; only their place on the slide changes. */
export async function setArrangement(actorId: string, acquisitionId: string, slideNumber: number, key: string) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  checkSlide(slideNumber);
  const chosen = ARRANGEMENTS.find((a) => a.key === key);
  if (!chosen) throw new StudioError("Choose one of the layouts listed.");
  await saveArrangement(actorId, acquisitionId, slideNumber, chosen.key === "standard" ? null : chosen.key);
  return `Layout: ${chosen.label}.`;
}

/** Move a slide so it comes right before another one, or last. Every slide's place is then written down. */
export async function moveSlide(actorId: string, acquisitionId: string, slideNumber: number, before: number | null) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  checkSlide(slideNumber);
  if (before !== null) checkSlide(before);
  if (before === slideNumber) return "The slide is already there.";
  const settings = await db.deckSlideSetting.findMany({ where: { acquisitionId } });
  const place = new Map(settings.map((s) => [s.slideNumber, s.position]));
  const numbers = Array.from({ length: SLIDES }, (_, i) => i + 1);
  const order = numbers.sort((a, b) => (place.get(a) ?? a) - (place.get(b) ?? b) || a - b).filter((n) => n !== slideNumber);
  order.splice(before === null ? order.length : order.indexOf(before), 0, slideNumber);
  await db.$transaction(
    order.map((n, i) =>
      db.deckSlideSetting.upsert({
        where: at(acquisitionId, n),
        create: { acquisitionId, slideNumber: n, position: i + 1, updatedById: actorId },
        update: { position: i + 1 },
      }),
    ),
  );
  await audit(acquisitionId, actorId, "deck.slide_moved", acquisitionId, undefined, { slide: slideNumber, before, order });
  return `Slide ${slideNumber} moved.`;
}

export async function resetOrder(actorId: string, acquisitionId: string) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  await db.deckSlideSetting.updateMany({ where: { acquisitionId }, data: { position: null } });
  await audit(acquisitionId, actorId, "deck.order_reset", acquisitionId, undefined, {});
  return "The slides are back in their standard order.";
}

/** Chooses which slides go into exports. */
export async function setSlidesIncluded(actorId: string, acquisitionId: string, slideNumbers: number[], included: boolean) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  if (slideNumbers.length === 0) throw new StudioError("Choose at least one slide.");
  slideNumbers.forEach(checkSlide);
  await db.$transaction(
    slideNumbers.map((slideNumber) =>
      db.deckSlideSetting.upsert({
        where: at(acquisitionId, slideNumber),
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
 * Keep the slide's figures as they are now, so A2IK can say "Check your wording" when one changes. Called after words
 * are saved. While such a warning is open it stays, until the person says the wording is still right (`confirmed`).
 */
export async function rememberFigures(actorId: string, acquisitionId: string, slideNumber: number, slides: SlideContent[], confirmed = false) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  const slide = slides.find((s) => s.number === slideNumber);
  const row = await db.deckSlideSetting.findUnique({ where: at(acquisitionId, slideNumber) });
  if (!slide || !row) throw new StudioError("There are no words on this slide yet.");
  const comments = await db.deckComment.findMany({ where: { acquisitionId, slideNumber } });
  const setting: Setting = { ...row, figuresSeen: row.figuresSeen as Record<string, string> | null, editorName: null };
  if (!confirmed && applySettings([slide], [setting], comments)[0].changedFigures.length) return;
  await db.deckSlideSetting.update({ where: at(acquisitionId, slideNumber), data: { figuresSeen: figuresByName(slide) } });
  if (confirmed) await audit(acquisitionId, actorId, "deck.wording_confirmed", row.id, undefined, { slide: slideNumber });
}
