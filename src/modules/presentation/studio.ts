import { createHash } from "node:crypto";
import { db } from "@/lib/db";
import { CASE_ROLES, EDITOR_ROLES, PEOPLE_ROLES, requireAcquisitionAccess } from "@/security/access";
import type { AcquisitionRole } from "@/generated/prisma/enums";
import { DRAFT, type Arrangement, type SlideComment, type SlideContent } from "./deck-data";
import { StudioError } from "./studio-error";
import { fillFigures, slideFigures, unmatchedAmounts } from "./typed-figures";

/**
 * Presentation Studio (milestone 7 part 2, decision D-37): what people add to the code-built slides, the review
 * warnings and the Portfolio Director's approval of a deck version (decision D-20). People can write words, arrange
 * slides and leave them out (slide-edits.ts saves that); nobody can change a figure, which still comes from approved
 * records only. The AI plays no part.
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

/** What a person typed on a slide, before approved figures are filled in. */
export type TypedWords = { title: string | null; takeaway: string | null; notes: string | null; comments: SlideComment[] };
export type StudioSlide = SlideContent & {
  codeTitle: string;
  titleEditedBy: string | null;
  wordsBy: string | null; // who last wrote words on the slide, when there are any
  included: boolean;
  typed: TypedWords;
  problems: string[]; // each one stops the deck being approved
  changedFigures: string[]; // figures that moved after the words were written
};
export type Setting = {
  slideNumber: number;
  customTitle: string | null;
  included: boolean;
  editorName: string | null;
  takeaway?: string | null;
  notes?: string | null;
  arrangement?: string | null;
  position?: number | null;
  figuresSeen?: Record<string, string> | null;
};
export type Comment = SlideComment & { slideNumber: number };

/** Slides that show some people more than others (D-34, D-36). Words written there stay with the people who see it all. */
const RESTRICTED: Record<number, AcquisitionRole[]> = { 15: PEOPLE_ROLES, 26: CASE_ROLES };
export const mayReadWords = (role: AcquisitionRole, slideNumber: number) => RESTRICTED[slideNumber]?.includes(role) ?? true;
export const isRestrictedSlide = (slideNumber: number) => slideNumber in RESTRICTED;

/** The slide's approved figures by name, kept when words are written so a later change can be pointed out. */
export const figuresByName = (slide: SlideContent) => Object.fromEntries(slideFigures(slide).map((f) => [f.name, f.display]));

/** Pure: put people's words, order and include/leave-out choices onto the code-built slides. */
export function applySettings(slides: SlideContent[], settings: Setting[], comments: Comment[] = [], mayRead: (n: number) => boolean = () => true): StudioSlide[] {
  const byNumber = new Map(settings.map((s) => [s.slideNumber, s]));
  const place = (n: number) => byNumber.get(n)?.position ?? n;
  return [...slides].sort((a, b) => place(a.number) - place(b.number) || a.number - b.number).map((s) => withWords(s, byNumber.get(s.number), comments.filter((c) => c.slideNumber === s.number), mayRead(s.number)));
}

function withWords(s: SlideContent, set: Setting | undefined, comments: Comment[], readable: boolean): StudioSlide {
  const clean = (text: string | null | undefined) => (readable && text?.trim()) || null;
  const typed: TypedWords = {
    title: clean(set?.customTitle),
    takeaway: clean(set?.takeaway),
    notes: clean(set?.notes),
    comments: readable ? comments.map(({ id, text, x, y, w, h }) => ({ id, text, x, y, w, h })) : [],
  };
  const figures = slideFigures(s);
  const missing: string[] = [];
  const fill = (text: string) => {
    const filled = fillFigures(text, figures);
    missing.push(...filled.missing);
    return filled.text;
  };
  const title = typed.title ? fill(typed.title) : null;
  const takeaway = typed.takeaway ? fill(typed.takeaway) : undefined;
  const ownNotes = typed.notes ? fill(typed.notes) : undefined;
  const written = typed.comments.filter((c) => c.text.trim()).map((c) => ({ ...c, text: fill(c.text.trim()) }));
  const words = [title, takeaway, ownNotes, ...written.map((c) => c.text)].filter((w): w is string => Boolean(w));
  const editor = set?.editorName ?? "a team member";
  const seen = words.length ? set?.figuresSeen : null;
  const now = Object.fromEntries(figures.map((f) => [f.name, f.display]));
  return {
    ...s,
    codeTitle: s.title,
    title: title ?? s.title,
    titleEditedBy: title ? editor : null,
    wordsBy: words.length ? editor : null,
    included: set?.included ?? true,
    notes: title ? [`Title written by ${editor}; the title built from the records was: "${s.title}".`, ...(s.notes ?? [])] : s.notes,
    ...(takeaway ? { takeaway } : {}),
    ...(ownNotes ? { ownNotes } : {}),
    ...(written.length ? { comments: written } : {}),
    ...(set?.arrangement ? { arrangement: set.arrangement as Arrangement } : {}),
    typed,
    problems: [
      ...[...new Set(missing)].map((name) => `"${name}" is no longer an approved figure on this slide. Choose another figure or take it out.`),
      ...unmatchedAmounts(words.join("\n"), s, s.title).map((a) => `${a} isn't an approved figure on this slide. Change it, or insert an approved figure.`),
    ],
    changedFigures: Object.entries(seen ?? {}).filter(([name, was]) => now[name] !== was).map(([name, was]) => `${name} was ${was} and is ${now[name] ? `now ${now[name]}` : "no longer here"}`),
  };
}

/**
 * Pure: a fingerprint of exactly what an export contains (included slides in order, their words and every cell).
 * The same records and settings always give the same fingerprint; any change gives a new one. The theme isn't part of
 * it, because it changes no words. Parts nobody has used are left out, so older approvals still match.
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
      k: s.takeaway,
      c: s.comments?.map((c) => [c.text, c.x, c.y, c.w, c.h]),
      o: s.ownNotes,
      a: s.arrangement,
    }));
  return createHash("sha256").update(JSON.stringify(content)).digest("hex");
}

export type Warning = { number: number; title: string; tone: "warning" | "info"; message: string; blocks?: true };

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
    for (const message of s.problems) out.push({ number: s.number, title: s.title, tone: "warning", message, blocks: true });
    if (s.changedFigures.length) {
      const more = s.changedFigures.length > 3 ? `, and ${s.changedFigures.length - 3} more changed` : "";
      out.push({ number: s.number, title: s.title, tone: "warning", message: `Check your wording: ${s.changedFigures.slice(0, 3).join("; ")}${more}.` });
    }
    if (s.titleEditedBy) out.push({ number: s.number, title: s.title, tone: "info", message: `Title written by ${s.titleEditedBy}, not built from the records.` });
  }
  const left = slides.filter((s) => !s.included).length;
  if (left) out.push({ number: 0, title: "", tone: "info", message: `${left} ${left === 1 ? "slide is" : "slides are"} left out of exports.` });
  return out;
}

async function loadSettings(acquisitionId: string): Promise<Setting[]> {
  const rows = await db.deckSlideSetting.findMany({ where: { acquisitionId } });
  const editor = (r: (typeof rows)[number]) => r.wordsById ?? r.updatedById;
  const names = new Map((await db.user.findMany({ where: { id: { in: rows.map(editor) } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  return rows.map((r) => ({ ...r, figuresSeen: r.figuresSeen as Record<string, string> | null, editorName: names.get(editor(r)) ?? null }));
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
  const [slides, settings, comments] = await Promise.all([build(), loadSettings(acquisitionId), db.deckComment.findMany({ where: { acquisitionId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] })]);
  const studio = applySettings(slides, settings, comments, (n) => mayReadWords(membership.role, n));
  const hash = deckHash(studio);
  return {
    slides: studio,
    hash,
    warnings: reviewWarnings(studio),
    approval: await approvalState(acquisitionId, hash),
    canEdit: EDITOR_ROLES.includes(membership.role),
    reordered: settings.some((s) => s.position !== null && s.position !== undefined),
    canApprove: membership.role === "PORTFOLIO_DIRECTOR",
  };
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
  const wrong = included.filter((s) => s.problems.length);
  if (wrong.length) throw new StudioError(`Slide ${wrong[0].number}: ${wrong[0].problems[0]}${wrong.length > 1 ? ` Slides ${wrong.slice(1).map((s) => s.number).join(", ")} need a look too.` : ""}`);
  if (approval?.current) throw new StudioError(`This version is already approved (version ${approval.version}).`);
  const version = (approval?.version ?? 0) + 1;
  const row = await db.deckApproval.create({ data: { acquisitionId, version, contentHash: hash, slideCount: included.length, approvedById: actorId, note: note.trim().slice(0, 1000) || null } });
  await db.auditEvent.create({ data: { acquisitionId, actorId, action: "deck.approved", entityType: "DeckApproval", entityId: row.id, after: { version, hash, slides: included.map((s) => s.number) } } });
  return `Deck version ${version} approved (${included.length} ${included.length === 1 ? "slide" : "slides"}).`;
}
