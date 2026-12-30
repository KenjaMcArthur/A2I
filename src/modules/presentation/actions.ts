"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { VaultError } from "@/modules/documents/vault";
import { RetentionError } from "@/modules/acquisitions/retention";
import { getCurrentUser } from "@/security/session";
import { AccessDeniedError } from "@/security/access";
import type { ActionState } from "@/modules/assessment/actions";
import { addComment, deleteComment, moveSlide, placeComment, resetOrder, setArrangement, setCommentText, setOwnNotes, setSlidesIncluded, setSlideTitle, setTakeaway } from "./slide-edits";
import { StudioError } from "./studio-error";
import { canOpenHere } from "./open-deck";
import { MAX_DECK_BYTES } from "./read-pptx";
import { chooseTheme, deleteTemplate, uploadTemplate } from "./theme-service";
import { approveDeckVersion, checkReturnedDeck, notePresentFigures, openDeckInPowerPoint } from "./service";

/** Runs a Studio change and turns the expected refusals into plain messages. */
async function run(denied: string, work: (userId: string) => Promise<string>): Promise<ActionState> {
  const user = await getCurrentUser();
  try {
    const message = await work(user.id);
    refresh();
    return { message };
  } catch (e) {
    if (e instanceof StudioError || e instanceof VaultError || e instanceof RetentionError) return { error: e.message };
    if (e instanceof AccessDeniedError) return { error: denied };
    throw e;
  }
}

const EDITORS_ONLY = "Only an Integration Manager or Portfolio Director of this acquisition can change the deck.";

/** One change made on the slide itself. The Studio sends it as soon as the person leaves the box or lets go of it. */
export type SlideEdit =
  | { kind: "title" | "takeaway" | "notes"; text: string }
  | { kind: "comment"; id: string; text: string }
  | { kind: "add-comment"; room: "side" | "below" }
  | { kind: "place-comment"; id: string; x: number; y: number; w: number; h: number }
  | { kind: "delete-comment"; id: string }
  | { kind: "layout"; key: string }
  | { kind: "move"; before: number | null }
  | { kind: "standard-order" }
  | { kind: "wording-ok" };

export async function editSlideAction(acquisitionId: string, slideNumber: number, edit: SlideEdit): Promise<ActionState> {
  return run(EDITORS_ONLY, async (userId) => {
    switch (edit.kind) {
      case "title":
      case "takeaway":
      case "notes":
      case "comment": {
        const text = String(edit.text ?? "");
        const message =
          edit.kind === "comment"
            ? await setCommentText(userId, acquisitionId, String(edit.id), text)
            : await { title: setSlideTitle, takeaway: setTakeaway, notes: setOwnNotes }[edit.kind](userId, acquisitionId, slideNumber, text);
        await notePresentFigures(userId, acquisitionId, slideNumber);
        return message;
      }
      case "add-comment":
        return addComment(userId, acquisitionId, slideNumber, edit.room === "side" ? "side" : "below");
      case "place-comment":
        return placeComment(userId, acquisitionId, String(edit.id), { x: Number(edit.x), y: Number(edit.y), w: Number(edit.w), h: Number(edit.h) });
      case "delete-comment":
        return deleteComment(userId, acquisitionId, String(edit.id));
      case "layout":
        return setArrangement(userId, acquisitionId, slideNumber, String(edit.key));
      case "move":
        return moveSlide(userId, acquisitionId, slideNumber, edit.before === null ? null : Number(edit.before));
      case "standard-order":
        return resetOrder(userId, acquisitionId);
      case "wording-ok":
        await notePresentFigures(userId, acquisitionId, slideNumber, true);
        return "Noted: your wording is still right.";
      default:
        throw new StudioError("A2IK doesn't know that change.");
    }
  });
}

/** One slide's checkbox, or a whole section's "Include all" / "Leave out all". */
export async function setIncludedAction(acquisitionId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const slides = String(form.get("slides") ?? "")
    .split(",")
    .map(Number)
    .filter((n) => Number.isInteger(n) && n > 0);
  const included = form.get("included") === "true";
  return run(EDITORS_ONLY, (userId) => setSlidesIncluded(userId, acquisitionId, slides, included));
}

export async function approveDeckAction(acquisitionId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  return run("Only the Portfolio Director can approve the deck.", (userId) => approveDeckVersion(userId, acquisitionId, String(form.get("note") ?? "")));
}

/** "Open in PowerPoint": saves a new copy on this PC and opens it. Refused when A2IK runs on another computer. */
export async function openDeckAction(acquisitionId: string, _prev: ActionState): Promise<ActionState> {
  const host = (await headers()).get("host");
  return run("You no longer have access to this acquisition.", async (userId) => {
    if (!canOpenHere(host)) throw new StudioError("A2IK isn't running on this computer, so it can't open PowerPoint here. Use Download PowerPoint.");
    const { fullPath, opened } = await openDeckInPowerPoint(userId, acquisitionId);
    return `${opened ? "Opening in PowerPoint. Saved as" : "The deck was saved but not opened. Open it yourself from"} ${fullPath}`;
  });
}

export type CheckState = { error?: string; result?: Awaited<ReturnType<typeof checkReturnedDeck>> };

/** "Check a returned deck": lists what someone changed. Nothing is accepted, and the file isn't kept. */
export async function checkDeckAction(acquisitionId: string, _prev: CheckState, form: FormData): Promise<CheckState> {
  const user = await getCurrentUser();
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose the PowerPoint file that came back." };
  if (file.size > MAX_DECK_BYTES) return { error: "The file is larger than 20 MB." };
  try {
    return { result: await checkReturnedDeck(user.id, acquisitionId, file.name, new Uint8Array(await file.arrayBuffer())) };
  } catch (e) {
    if (e instanceof StudioError) return { error: e.message };
    if (e instanceof AccessDeniedError) return { error: "Only an Integration Manager or Portfolio Director of this acquisition can check a returned deck." };
    throw e;
  }
}

/** Upload a PowerPoint template. It appears in the theme choice, and nothing changes until someone uses it. */
export async function uploadTemplateAction(acquisitionId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a PowerPoint template first." };
  return run(EDITORS_ONLY, async (userId) => {
    const { name, whyNotFull } = await uploadTemplate(userId, acquisitionId, file.name, new Uint8Array(await file.arrayBuffer()), form.get("mayUse") === "yes");
    return `Read "${name}". ${whyNotFull ? "Only its colours and fonts can be used." : "Check it below, then use it."}`;
  });
}

/** Use a standard theme, or a template with one of its layouts, then open the slides. */
export async function chooseThemeAction(acquisitionId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const templateId = String(form.get("templateId") ?? "");
  const result = await run(EDITORS_ONLY, (userId) =>
    chooseTheme(userId, acquisitionId, templateId ? { templateId, layoutPart: String(form.get("layout") ?? "") || null } : { themeKey: String(form.get("theme") ?? "") }),
  );
  if (result.error) return result;
  redirect(`/acquisitions/${acquisitionId}/presentation`);
}

export async function deleteTemplateAction(acquisitionId: string, templateId: string, _prev: ActionState): Promise<ActionState> {
  return run(EDITORS_ONLY, (userId) => deleteTemplate(userId, acquisitionId, templateId));
}
